# 🧠 NeuroScan AI — Automated Fetal Head Segmentation

> **End-to-end AI platform for fetal head segmentation, HC measurement, and clinical decision support**

![Python](https://img.shields.io/badge/Python-3.10+-blue?logo=python)
![PyTorch](https://img.shields.io/badge/PyTorch-2.x-EE4C2C?logo=pytorch)
![FastAPI](https://img.shields.io/badge/FastAPI-0.100+-009688?logo=fastapi)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react)
![License](https://img.shields.io/badge/License-MIT-green)

---

## 📌 Overview

**NeuroScan AI** is a full-stack clinical decision support system for fetal neurosonology. Upload a fetal head ultrasound image and instantly receive:

- ✅ Pixel-accurate head segmentation (U-Net++)
- 📏 Head Circumference (HC) via **Ramanujan's ellipse formula**
- 📅 Gestational Age (GA) estimation + Normal/Abnormal classification
- 🔍 **Grad-CAM** explainability heatmaps
- 🤖 **Auto-generated clinical summary** (Qwen 2.5 via Ollama)
- 💬 **Clinical Copilot** — conversational AI for doctor Q&A
- 📈 Downloadable HC normogram chart with accuracy metrics

> ⚠️ **Disclaimer:** For research and educational purposes only. Not a substitute for professional medical diagnosis.

---

## 🏆 Model Performance (HC18 Dataset)

| Metric | Head | Mean |
|--------|------|------|
| Dice Score | **0.9700** | 0.9700 |
| IoU (Jaccard) | **0.9424** | 0.9424 |
| Accuracy | **0.9820** | 0.9820 |
| F1 Score | **0.9700** | 0.9700 |
| Precision | **0.9703** | 0.9703 |
| Recall | **0.9705** | 0.9705 |

Training: **50 epochs** · **175.6 min** · Best Val Dice: **0.9700** · Train Loss: **0.0368**

---

## 🌟 Key Features

| # | Feature | Details |
|---|---------|---------|
| 1 | **U-Net++ Segmentation** | 4-level nested encoder/decoder, ~265–590ms inference |
| 2 | **HC Measurement** | Ramanujan ellipse formula: `HC = π×[3(a+b)−√((3a+b)(a+3b))]` |
| 3 | **GA Estimation** | Hadlock 1984 regression, weeks 12–40 |
| 4 | **Normal/Abnormal Classification** | Hadlock ±2 SD reference ranges |
| 5 | **Grad-CAM (XAI)** | Hook-based attention maps on U-Net++ bottleneck |
| 6 | **Clinical Copilot** | Qwen 2.5 LLM via Ollama — fully local, scan-aware |
| 7 | **Auto Clinical Summary** | 7-section structured report, streaming tokens |
| 8 | **HC Normogram Chart** | Downloadable PNG vs Hadlock bands, Z-score, MAE |
| 9 | **Drag-to-Compare Slider** | Interactive original vs overlay/Grad-CAM |
| 10 | **Premium Dark UI** | React + Glassmorphism + Aurora animated background |

---

## 🆕 Novelty vs Existing Work

| Feature | Existing Tools | NeuroScan AI |
|---------|---------------|--------------|
| HC formula | Pixel counting / basic ellipse | **Ramanujan's approximation** (higher precision) |
| Explainability | None — black box | **Grad-CAM on U-Net++ segmentation** |
| Clinical AI | None | **Local Qwen 2.5** — scan-aware Q&A, zero cloud |
| Auto report | None | **Streaming 7-section clinical summary** |
| Normogram | None | **Downloadable chart with Z-score & MAE** |
| Interface | MATLAB/Python scripts | **Full-stack web app** |
| Privacy | Cloud APIs | **100% local inference** |

---

## 🗂️ Project Structure

```
fetal_new/
├── backend/
│   ├── app.py                  # FastAPI server (predict, chat, summary, chart)
│   ├── inference.py            # U-Net++ inference + HC + Grad-CAM
│   ├── model.py                # U-Net++ architecture
│   ├── generate_hc_chart.py    # HC normogram chart generator
│   └── training_logs/          # Metrics, charts, methodology diagram
│
└── frontend/
    └── src/
        ├── App.jsx             # Root layout
        └── components/
            ├── ResultsPanel.jsx     # Analysis dashboard
            ├── ClinicalSummary.jsx  # Auto clinical report
            ├── ClinicalCopilot.jsx  # LLM chat interface
            ├── ExplainableAI.jsx    # Grad-CAM XAI panel
            └── ImageUpload.jsx      # Upload zone
```

---

## 🚀 Getting Started

### Prerequisites
- Python 3.10+
- Node.js 18+
- [Ollama](https://ollama.ai) installed with Qwen 2.5: `ollama pull qwen2.5`
- Trained model weights (`.pth`) placed in `backend/saved_models/`

### Backend Setup
```bash
cd backend
pip install -r requirements.txt
uvicorn app:app --host 0.0.0.0 --port 8000
```

### Frontend Setup
```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** in your browser.

---

## 🔌 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/predict/` | Upload US image → segmentation + HC + Grad-CAM |
| `POST` | `/chat/` | Streaming clinical copilot (Qwen 2.5) |
| `POST` | `/summary/` | Auto-generate structured clinical summary |
| `GET` | `/chart/hc/` | Download HC normogram PNG |
| `GET` | `/health` | Health check |

---

## 🧪 Methodology

9-step pipeline:
1. **Ultrasound Data Acquisition** — fetal head US images
2. **Preprocessing** — resize 256×256, normalize, denoise, contrast enhance
3. **Data Augmentation** — rotation, flips, brightness, contrast, scaling
4. **U-Net++ Segmentation** — encoder/decoder with dense skip connections
5. **HC Extraction** — ellipse fitting + Ramanujan formula + pixel-to-mm scaling
6. **Clinical Analysis** — GA estimation, ±2 SD classification, Z-score
7. **Clinical Copilot** — Qwen 2.5 local LLM with scan-aware context
8. **Diagnostic Report** — 7-section auto-summary for clinicians
9. **Outputs** — charts, normogram, evaluation metrics

---

## 📊 Training Charts

| Chart | Description |
|-------|-------------|
| `training_logs/loss_curve.png` | Train vs validation loss over 50 epochs |
| `training_logs/dice_curve.png` | Dice score progression |
| `training_logs/evaluation_results.png` | Per-class metric bars |
| `training_logs/hc_model_accuracy_chart.png` | 6-metric evaluation grid |
| `training_logs/methodology_diagram.png` | Full 9-step methodology diagram |

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Deep Learning | PyTorch 2.x |
| Model | U-Net++ (custom) |
| Accelerator | Apple MPS / CUDA |
| Backend | FastAPI + Uvicorn |
| LLM | Ollama + Qwen 2.5 |
| Charts | Matplotlib |
| Frontend | React 18 + Vite |
| Dataset | HC18 Grand Challenge |

---

## 📝 Citation

If you use this work, please cite:
```
NeuroScan AI — Automated Fetal Head Segmentation with HC Measurement and Clinical Decision Support
GitHub: https://github.com/mhdnabeel123/Automated-fetus-head-segmentation
```

---

## 📄 License

MIT License — see [LICENSE](LICENSE) for details.

> ⚠️ All AI-generated outputs are for **research and educational purposes only** and must be validated by a qualified medical professional before clinical use.
