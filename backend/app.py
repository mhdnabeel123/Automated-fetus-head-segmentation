"""
FastAPI Backend for Fetal Brain Segmentation.
Provides REST API for image upload, inference, and result retrieval.
"""

import io
import time
import logging
from pathlib import Path
from datetime import datetime
from contextlib import asynccontextmanager

from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import uvicorn

from inference import get_predictor

# Logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s | %(levelname)s | %(message)s',
    datefmt='%Y-%m-%d %H:%M:%S',
)
logger = logging.getLogger(__name__)

# Supported image types
ALLOWED_TYPES = {'image/jpeg', 'image/png', 'image/bmp', 'image/tiff', 'image/webp'}
MAX_FILE_SIZE = 20 * 1024 * 1024  # 20MB


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Load model on startup."""
    logger.info("🚀 Loading segmentation model...")
    try:
        predictor = get_predictor()
        logger.info(f"✅ Model loaded successfully (device: {predictor.device})")
    except Exception as e:
        logger.error(f"❌ Failed to load model: {e}")
    yield
    logger.info("👋 Shutting down...")


app = FastAPI(
    title="Fetal Head Segmentation API",
    description="AI-powered fetal head circumference segmentation from ultrasound images using U-Net++",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


import json
import httpx
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import List, Optional, Dict, Any


OLLAMA_BASE = "http://localhost:11434"
OLLAMA_MODEL = "qwen2.5:latest"


class ChatMessage(BaseModel):
    role: str   # "user" | "assistant"
    content: str


class ChatRequest(BaseModel):
    messages: List[ChatMessage]
    context: Optional[Dict[str, Any]] = None   # scan analysis result dict


def _build_system_prompt(context: Optional[Dict[str, Any]]) -> str:
    """Build a scan-aware system prompt from the current analysis context."""
    base = (
        "You are the Clinical Copilot of NeuroScan AI — a specialist assistant for "
        "fetal neurosonology and obstetric ultrasound interpretation. "
        "You help clinicians and researchers understand fetal head segmentation results "
        "produced by a U-Net++ deep learning model.\n\n"
        "Guidelines:\n"
        "- Be concise, accurate, and clinically relevant.\n"
        "- Always remind the user that AI results are for research/educational purposes only "
        "and must be verified by a qualified medical professional.\n"
        "- Use markdown for structure (bold, bullet lists) but keep it readable.\n"
        "- When asked about measurements, reference published normograms (Hadlock, INTERGROWTH-21).\n"
        "- Never make a definitive diagnosis — always say 'suggests', 'may indicate', 'warrants further evaluation'.\n"
    )

    if not context:
        return base

    hc = context.get("head_circumference") or {}
    conf = context.get("confidence", 0)
    structs = context.get("detected_structures", [])
    img = context.get("image_size", {})

    scan_info = "\n\n--- CURRENT SCAN ANALYSIS ---\n"
    scan_info += f"- Model confidence: {conf*100:.1f}%\n"
    scan_info += f"- Detected structures: {', '.join(structs) if structs else 'None'}\n"
    scan_info += f"- Image resolution: {img.get('width','?')}×{img.get('height','?')} px\n"

    if hc.get("hc_mm") is not None:
        scan_info += f"- Head Circumference (Ramanujan ellipse): {hc['hc_mm']} mm ({hc.get('hc_cm','?')} cm)\n"
        scan_info += f"- Estimated Gestational Age: ~{hc.get('estimated_ga_weeks','?')} weeks\n"
        scan_info += f"- HC Status: {hc.get('status','unknown').upper()}\n"
        r = hc.get("normal_range_mm") or {}
        if r:
            scan_info += f"- Normal range for this GA: {r.get('min','?')}–{r.get('max','?')} mm (±2 SD, Hadlock et al.)\n"

    scan_info += "\nAnswer questions with reference to the above scan data when relevant."
    return base + scan_info


async def _stream_ollama(messages: list, system: str):
    """Async generator that streams tokens from Ollama chat API."""
    payload = {
        "model": OLLAMA_MODEL,
        "messages": [{"role": "system", "content": system}] + messages,
        "stream": True,
        "options": {"temperature": 0.35, "num_predict": 512},
    }
    async with httpx.AsyncClient(timeout=120.0) as client:
        async with client.stream("POST", f"{OLLAMA_BASE}/api/chat", json=payload) as resp:
            resp.raise_for_status()
            async for line in resp.aiter_lines():
                if not line.strip():
                    continue
                try:
                    data = json.loads(line)
                    token = data.get("message", {}).get("content", "")
                    done  = data.get("done", False)
                    yield json.dumps({"token": token, "done": done}) + "\n"
                    if done:
                        break
                except Exception:
                    continue


# app.include_router(chat_router)  # Removed chatbot

@app.get("/")
async def root():
    """API root endpoint."""
    return {
        "name": "Fetal Head Segmentation API",
        "version": "1.0.0",
        "status": "running",
        "endpoints": {
            "predict":   "POST /predict/ - Upload image for segmentation",
            "chat":      "POST /chat/    - Clinical Copilot (streaming)",
            "chart_hc":  "GET  /chart/hc/?hc_mm=169.8&ga_weeks=15 - HC normogram PNG",
            "health":    "GET  /health   - Health check",
            "model_info":"GET  /model-info - Model metadata",
        }
    }


import io as _io
import tempfile, os
from fastapi.responses import FileResponse
from generate_hc_chart import generate_chart, compute_error_metrics


@app.get("/chart/hc/")
async def hc_chart(hc_mm: float, ga_weeks: int):
    """
    Generate and return a Head Circumference normogram PNG.
    Query params:
        hc_mm     – measured HC in millimetres
        ga_weeks  – estimated gestational age in weeks (12-40)
    Returns a downloadable PNG file.
    """
    if not (12 <= ga_weeks <= 40):
        raise HTTPException(status_code=400, detail="ga_weeks must be 12–40")
    if hc_mm <= 0:
        raise HTTPException(status_code=400, detail="hc_mm must be positive")

    tmp = tempfile.NamedTemporaryFile(suffix='.png', delete=False)
    try:
        tmp.close()
        generate_chart(hc_mm, ga_weeks, tmp.name)
        return FileResponse(
            tmp.name,
            media_type='image/png',
            filename=f'hc_normogram_GA{ga_weeks}w_{hc_mm}mm.png',
            headers={'Content-Disposition': f'attachment; filename="hc_normogram_GA{ga_weeks}w_{hc_mm}mm.png"'},
        )
    except Exception as e:
        os.unlink(tmp.name)
        logger.error(f"Chart generation error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Chart generation failed: {e}")


@app.get("/chart/hc/metrics/")
async def hc_metrics(hc_mm: float, ga_weeks: int):
    """Return accuracy metrics JSON for the given HC/GA combination."""
    if not (12 <= ga_weeks <= 40):
        raise HTTPException(status_code=400, detail="ga_weeks must be 12–40")
    return compute_error_metrics(hc_mm, ga_weeks)


@app.get("/health")
async def health_check():
    """Health check endpoint."""
    try:
        predictor = get_predictor()
        model_loaded = predictor.model is not None
    except Exception:
        model_loaded = False

    return {
        "status": "healthy" if model_loaded else "degraded",
        "model_loaded": model_loaded,
        "timestamp": datetime.now().isoformat(),
    }


@app.get("/model-info")
async def model_info():
    """Return model metadata."""
    try:
        predictor = get_predictor()
        return {
            "architecture": "U-Net++ (Nested U-Net)",
            "input_size": "256x256 grayscale",
            "num_classes": 2,
            "classes": ["Background", "Head"],
            "device": str(predictor.device),
            "training_info": predictor.model_info,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/chat/")
async def chat(request: ChatRequest):
    """
    Clinical Copilot chat endpoint.
    Streams tokens from Ollama qwen2.5 with a scan-aware system prompt.
    Returns: NDJSON stream  {"token": "...", "done": false}
    """
    system = _build_system_prompt(request.context)
    messages = [{"role": m.role, "content": m.content} for m in request.messages]

    try:
        return StreamingResponse(
            _stream_ollama(messages, system),
            media_type="application/x-ndjson",
            headers={"X-Accel-Buffering": "no", "Cache-Control": "no-cache"},
        )
    except Exception as e:
        logger.error(f"Chat error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Chat failed: {str(e)}")


class SummaryRequest(BaseModel):
    context: Dict[str, Any]   # full predict result dict


def _build_summary_prompt(context: Dict[str, Any]) -> str:
    """Build a structured clinical summary prompt from scan context."""
    hc      = context.get("head_circumference") or {}
    conf    = context.get("confidence", 0)
    structs = context.get("detected_structures", [])
    img     = context.get("image_size", {})
    expl    = context.get("explanation", "")

    hc_mm     = hc.get("hc_mm")
    hc_cm     = hc.get("hc_cm")
    ga        = hc.get("estimated_ga_weeks")
    status    = (hc.get("status") or "unknown").upper()
    norm      = hc.get("normal_range_mm") or {}
    norm_min  = norm.get("min")
    norm_max  = norm.get("max")

    system = (
        "You are a specialist fetal neurosonology AI assistant generating a structured clinical summary "
        "for a medical professional (doctor/radiologist/sonographer). "
        "Write clearly, use clinical language, and be concise. "
        "Structure your response EXACTLY as shown below with these section headers. "
        "Never fabricate data — use only the values provided.\n\n"
        "Use this exact format:\n"
        "## OVERALL VERDICT\n[NORMAL or ABNORMAL] — one sentence reason\n\n"
        "## KEY FINDINGS\n- bullet point findings\n\n"
        "## HEAD CIRCUMFERENCE ANALYSIS\nDetailed HC interpretation\n\n"
        "## GESTATIONAL AGE ASSESSMENT\nGA interpretation\n\n"
        "## CLINICAL INTERPRETATION\nWhat this means clinically\n\n"
        "## RECOMMENDATIONS\n- bullet point next steps for the clinician\n\n"
        "## DISCLAIMER\nOne line research/educational disclaimer."
    )

    user = (
        f"Generate a clinical summary for the following fetal ultrasound analysis:\n\n"
        f"- Model confidence: {conf*100:.1f}%\n"
        f"- Detected structures: {', '.join(structs) if structs else 'None'}\n"
        f"- Image resolution: {img.get('width','?')}×{img.get('height','?')} px\n"
    )
    if hc_mm is not None:
        user += (
            f"- Head Circumference (HC): {hc_mm} mm ({hc_cm} cm) [Ramanujan ellipse formula]\n"
            f"- Estimated Gestational Age: ~{ga} weeks\n"
            f"- HC Status: {status}\n"
        )
        if norm_min and norm_max:
            user += f"- Normal range for GA {ga}w: {norm_min}–{norm_max} mm (±2 SD, Hadlock et al.)\n"
    if expl:
        user += f"- Model explanation: {expl}\n"

    user += "\nProvide the structured clinical summary now."
    return system, user


@app.post("/summary/")
async def generate_summary(request: SummaryRequest):
    """
    Auto-generate a structured clinical summary for the uploaded scan.
    Streams NDJSON tokens from Qwen 2.5 via Ollama.
    Returns: NDJSON stream  {\"token\": \"...\", \"done\": false}
    """
    try:
        system, user_msg = _build_summary_prompt(request.context)
        messages = [{"role": "user", "content": user_msg}]
        return StreamingResponse(
            _stream_ollama(messages, system),
            media_type="application/x-ndjson",
            headers={"X-Accel-Buffering": "no", "Cache-Control": "no-cache"},
        )
    except Exception as e:
        logger.error(f"Summary error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Summary failed: {str(e)}")


@app.post("/predict/")
async def predict(file: UploadFile = File(...)):
    """
    Perform fetal head segmentation on uploaded ultrasound image.

    Returns segmentation mask, overlay, heatmap as base64, plus metrics.
    """
    request_start = time.time()

    # Validate file type
    if file.content_type and file.content_type not in ALLOWED_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type: {file.content_type}. Supported: {', '.join(ALLOWED_TYPES)}"
        )

    # Read file
    try:
        contents = await file.read()
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to read file: {str(e)}")

    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=400,
            detail=f"File too large ({len(contents) / 1024 / 1024:.1f} MB). Max: {MAX_FILE_SIZE / 1024 / 1024:.0f} MB"
        )

    if len(contents) == 0:
        raise HTTPException(status_code=400, detail="Empty file uploaded")

    # Run inference
    try:
        predictor = get_predictor()
        result = predictor.predict(contents)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=f"Model not available: {str(e)}")
    except Exception as e:
        logger.error(f"Inference error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Inference failed: {str(e)}")

    total_time = (time.time() - request_start) * 1000

    logger.info(
        f"📊 Prediction complete | "
        f"File: {file.filename} | "
        f"Size: {len(contents) / 1024:.1f} KB | "
        f"Inference: {result['inference_time_ms']:.1f} ms | "
        f"Total: {total_time:.1f} ms | "
        f"Confidence: {result['confidence']:.2%}"
    )

    return {
        "success": True,
        "filename": file.filename,
        "mask": result['mask_b64'],
        "overlay": result['overlay_b64'],
        "heatmap": result['heatmap_b64'],
        "gradcam": result.get('gradcam_b64'),
        "confidence": result['confidence'],
        "class_scores": result['class_scores'],
        "detected_structures": result['detected_structures'],
        "explanation": result['explanation'],
        "inference_time_ms": result['inference_time_ms'],
        "total_time_ms": round(total_time, 2),
        "image_size": result['image_size'],
        "head_circumference": result.get('head_circumference'),
    }


if __name__ == "__main__":
    uvicorn.run(
        "app:app",
        host="0.0.0.0",
        port=8000,
        reload=False,
        log_level="info",
    )
