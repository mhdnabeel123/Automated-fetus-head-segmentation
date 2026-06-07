"""
Inference Pipeline for Fetal Brain Segmentation.
Handles model loading, image preprocessing, prediction, and visualization generation.
"""

import io
import base64
import time
import math
from pathlib import Path

import numpy as np
from PIL import Image
import cv2

import torch
import torch.nn.functional as F

from model import UNetPlusPlus

# ---------------------------------------------------------------------------
# Head Circumference (HC) – clinical reference ranges in mm
# Source: Hadlock et al. / ISUOG / WHO fetal biometry charts
# Keyed by gestational week (GA), value = (min_mm, max_mm) for ±2 SD
# ---------------------------------------------------------------------------
HC_NORMAL_RANGES = {
    12: (62,  88),
    13: (76, 104),
    14: (90, 120),
    15: (104, 136),
    16: (118, 152),
    17: (132, 168),
    18: (146, 184),
    19: (160, 200),
    20: (174, 216),
    21: (188, 232),
    22: (202, 248),
    23: (216, 264),
    24: (228, 278),
    25: (240, 292),
    26: (252, 306),
    27: (264, 318),
    28: (274, 330),
    29: (284, 342),
    30: (294, 354),
    31: (302, 364),
    32: (310, 374),
    33: (318, 384),
    34: (324, 392),
    35: (330, 400),
    36: (336, 406),
    37: (340, 412),
    38: (344, 418),
    39: (348, 422),
    40: (350, 426),
}

# Default pixel-to-mm scale for the HC18 benchmark dataset
# (standard fetal US images: pixel spacing approx 0.154 mm/pixel at native 800x540 res)
HC18_PIXEL_SPACING_MM = 0.154   # mm per pixel at native resolution
HC18_NATIVE_SIZE = 800          # native image width in pixels

# Constants
IMG_SIZE = 256
NUM_CLASSES = 2
CLASS_NAMES = ['Background', 'Head']

# Visualization colors (RGBA)
CLASS_COLORS = np.array([
    [0, 0, 0, 0],          # Background - transparent
    [255, 60, 60, 180],     # Head - red
], dtype=np.uint8)

# Solid colors for mask display
CLASS_COLORS_SOLID = np.array([
    [20, 20, 30],           # Background - dark
    [255, 60, 60],          # Head - red
], dtype=np.uint8)


# ---------------------------------------------------------------------------
# Grad-CAM hook helper
# ---------------------------------------------------------------------------
class GradCAMHook:
    """
    Forward + backward hook pair for Grad-CAM on a single nn.Module layer.

    Usage:
        hook = GradCAMHook(model.conv4_0)
        ... forward pass ...
        ... backward pass ...
        cam = hook.compute()   # (H, W) numpy array in [0,1]
        hook.remove()
    """

    def __init__(self, layer: 'nn.Module'):
        self._activations = None
        self._gradients   = None
        self._fh = layer.register_forward_hook(self._save_activations)
        self._bh = layer.register_full_backward_hook(self._save_gradients)

    def _save_activations(self, _module, _inp, output):
        self._activations = output.detach()   # (1, C, H, W)

    def _save_gradients(self, _module, _grad_in, grad_out):
        self._gradients = grad_out[0].detach()  # (1, C, H, W)

    def compute(self) -> np.ndarray:
        """Return ReLU-normalised CAM as (H, W) float32 in [0, 1]."""
        if self._activations is None or self._gradients is None:
            raise RuntimeError('Grad-CAM hooks have not fired yet.')
        # Global average pool gradients over spatial dims
        weights = self._gradients.mean(dim=(2, 3), keepdim=True)  # (1, C, 1, 1)
        cam = (weights * self._activations).sum(dim=1).squeeze(0)  # (H, W)
        cam = cam.cpu().numpy()
        cam = np.maximum(cam, 0)          # ReLU
        if cam.max() > 0:
            cam = cam / cam.max()         # normalise to [0, 1]
        return cam.astype(np.float32)

    def remove(self):
        self._fh.remove()
        self._bh.remove()


class SegmentationPredictor:
    """Manages model loading and inference for segmentation."""

    def __init__(self, model_path=None, device=None):
        if device is None:
            if torch.cuda.is_available():
                self.device = torch.device('cuda')
            elif hasattr(torch.backends, 'mps') and torch.backends.mps.is_available():
                self.device = torch.device('mps')
            else:
                self.device = torch.device('cpu')
        else:
            self.device = torch.device(device)

        self.model = None
        self.model_info = {}

        if model_path:
            self.load_model(model_path)

    def load_model(self, model_path):
        """Load trained model from checkpoint."""
        model_path = Path(model_path)
        if not model_path.exists():
            raise FileNotFoundError(f"Model not found: {model_path}")

        self.model = UNetPlusPlus(in_channels=1, num_classes=NUM_CLASSES, deep_supervision=True)

        checkpoint = torch.load(model_path, map_location=self.device, weights_only=False)
        self.model.load_state_dict(checkpoint['model_state_dict'])
        self.model = self.model.to(self.device)
        self.model.eval()

        self.model_info = {
            'epoch': checkpoint.get('epoch', 'unknown'),
            'val_dice': checkpoint.get('val_dice', {}),
            'val_loss': checkpoint.get('val_loss', 0),
            'device': str(self.device),
        }

        print(f"✅ Model loaded (epoch {self.model_info['epoch']}, device: {self.device})")

    def preprocess(self, image_bytes: bytes) -> tuple:
        """
        Preprocess uploaded image for inference.

        Returns:
            tensor: (1, 1, 256, 256) normalized tensor
            original_image: PIL Image (for overlay)
            original_size: (width, height)
        """
        img = Image.open(io.BytesIO(image_bytes))
        original_size = img.size  # (W, H)
        original_image = img.convert('RGB')

        # Convert to grayscale and resize
        gray = img.convert('L').resize((IMG_SIZE, IMG_SIZE), Image.BILINEAR)

        # Normalize to [0, 1]
        arr = np.array(gray, dtype=np.float32) / 255.0

        # To tensor: (1, 1, H, W)
        tensor = torch.from_numpy(arr).unsqueeze(0).unsqueeze(0).float()

        return tensor, original_image, original_size

    def validate_ultrasound(self, image: Image.Image):
        """Heuristic check to reject images that are clearly not ultrasound scans."""
        rgb = np.array(image.convert('RGB'))
        r = rgb[:, :, 0].astype(int)
        g = rgb[:, :, 1].astype(int)
        b = rgb[:, :, 2].astype(int)
        
        # Color difference check
        color_diff = np.mean(np.abs(r - g)) + np.mean(np.abs(r - b)) + np.mean(np.abs(g - b))
        if color_diff > 15:
            raise ValueError("The uploaded image appears to be in color. Please upload a grayscale ultrasound scan.")
            
        # Dark region check
        gray = np.array(image.convert('L'))
        dark_ratio = np.sum(gray < 25) / gray.size
        # Medical ultrasounds have significant black regions.
        if dark_ratio < 0.05:
            raise ValueError("The uploaded image lacks the characteristic dark background (acoustic shadowing) of an ultrasound scan.")

    @torch.no_grad()
    def predict(self, image_bytes: bytes) -> dict:
        """
        Run full inference pipeline.

        Args:
            image_bytes: Raw image bytes from upload

        Returns:
            dict with mask_b64, overlay_b64, heatmap_b64, gradcam_b64,
            confidence, class_scores, head_circumference, etc.
        """
        if self.model is None:
            raise RuntimeError("Model not loaded")

        start_time = time.time()

        # Preprocess
        tensor, original_image, original_size = self.preprocess(image_bytes)

        # Validate that it's actually an ultrasound
        self.validate_ultrasound(original_image)

        tensor = tensor.to(self.device)

        # ── Main inference (no_grad for speed) ──────────────────────────────
        output = self.model(tensor)           # (1, C, H, W)
        probabilities = F.softmax(output, dim=1)  # (1, C, H, W)

        # Move to CPU
        probs_np = probabilities.cpu().numpy()[0]  # (C, H, W)
        pred_classes = probs_np.argmax(axis=0)     # (H, W)

        inference_time = time.time() - start_time

        # Generate visualizations
        mask_image = self._create_mask_image(pred_classes, original_size)
        overlay_image = self._create_overlay(original_image, pred_classes, original_size)
        heatmap_image = self._create_heatmap(probs_np, original_size)

        # Confidence scores
        class_scores = {}
        for c in range(NUM_CLASSES):
            mask_c = (pred_classes == c)
            if mask_c.any():
                class_scores[CLASS_NAMES[c]] = round(float(probs_np[c][mask_c].mean()), 4)
            else:
                class_scores[CLASS_NAMES[c]] = 0.0

        overall_confidence = np.mean([v for k, v in class_scores.items() if k != 'Background' and v > 0])

        # Guardrail against out-of-distribution images (like MRIs or Fetal body scans)
        # Real fetal brain ultrasounds usually result in > 85% confidence. 
        # MRIs and out-of-distribution imaging tend to get 75-80% due to forced hallucination.
        if not np.isnan(overall_confidence) and overall_confidence < 0.82:
            raise ValueError(f"Model confidence too low ({overall_confidence:.1%}). The image appears to be an MRI, fetal body scan, or an unclear ultrasound. Please upload a clear fetal brain axial/sagittal plane.")

        # Explanation
        detected_structures = [
            name for name, score in class_scores.items()
            if name != 'Background' and score > 0.1
        ]
        explanation = self._generate_explanation(detected_structures, class_scores)

        # --- Head Circumference via Ramanujan's ellipse formula ---
        hc_result = self._compute_head_circumference(pred_classes, original_size)

        # --- Grad-CAM (separate forward+backward with gradients) ------------
        gradcam_image = self._compute_gradcam(tensor, original_image, original_size)

        return {
            'mask_b64':    self._pil_to_base64(mask_image),
            'overlay_b64': self._pil_to_base64(overlay_image),
            'heatmap_b64': self._pil_to_base64(heatmap_image),
            'gradcam_b64': self._pil_to_base64(gradcam_image),
            'confidence':  round(float(overall_confidence), 4) if not np.isnan(overall_confidence) else 0.0,
            'class_scores': class_scores,
            'detected_structures': detected_structures,
            'explanation': explanation,
            'inference_time_ms': round(inference_time * 1000, 2),
            'image_size': {'width': original_size[0], 'height': original_size[1]},
            'head_circumference': hc_result,
        }

    def _create_mask_image(self, pred_classes, original_size):
        """Create colored segmentation mask."""
        mask_rgb = CLASS_COLORS_SOLID[pred_classes]  # (H, W, 3)
        mask_img = Image.fromarray(mask_rgb, 'RGB')
        mask_img = mask_img.resize(original_size, Image.NEAREST)
        return mask_img

    def _create_overlay(self, original_image, pred_classes, original_size, alpha=0.5):
        """Create overlay of mask on original image."""
        # Resize mask colors to original size
        mask_rgba = CLASS_COLORS[pred_classes]  # (H, W, 4)
        mask_overlay = Image.fromarray(mask_rgba, 'RGBA')
        mask_overlay = mask_overlay.resize(original_size, Image.NEAREST)

        # Create overlay
        original_rgba = original_image.convert('RGBA')
        overlay = Image.alpha_composite(original_rgba, mask_overlay)
        return overlay.convert('RGB')

    def _compute_gradcam(
        self,
        tensor: torch.Tensor,
        original_image: Image.Image,
        original_size: tuple,
        target_class: int = 1,   # 1 = Head
    ) -> Image.Image:
        """
        Compute Grad-CAM for the bottleneck encoder layer (conv4_0).

        A separate forward+backward pass is run *with* gradients so we do not
        pollute the no_grad inference pass.  The resulting (H,W) activation map
        is colourised with the 'inferno' colormap and alpha-blended over the
        original ultrasound image.

        Args:
            tensor:         Preprocessed input tensor (1,1,256,256)
            original_image: Original PIL image (RGB)
            original_size:  (width, height) of original image
            target_class:   Class index to explain (1 = Head)

        Returns:
            PIL Image of the Grad-CAM overlay at original resolution.
        """
        import matplotlib
        matplotlib.use('Agg')
        import matplotlib.cm as cm

        self.model.eval()
        hook = GradCAMHook(self.model.conv4_0)

        try:
            # Forward pass with grad
            t = tensor.clone().requires_grad_(False)   # input doesn't need grad
            with torch.enable_grad():
                out = self.model(t)                    # (1, C, 256, 256)
                # Score = sum of logits for target class over all spatial positions
                score = out[0, target_class].sum()
                self.model.zero_grad()
                score.backward()

            cam = hook.compute()   # (H_enc, W_enc) in [0,1]
        except Exception as e:
            print(f'[GradCAM] Failed: {e}')
            hook.remove()
            # Return plain heatmap as fallback
            return self._create_heatmap(
                F.softmax(self.model(tensor), dim=1).cpu().numpy()[0],
                original_size
            )
        finally:
            hook.remove()

        # --- Upscale CAM to original image size ---
        cam_pil = Image.fromarray((cam * 255).astype(np.uint8), mode='L')
        cam_pil = cam_pil.resize(original_size, Image.BILINEAR)
        cam_np  = np.array(cam_pil) / 255.0  # (H, W) in [0,1]

        # --- Colourise with inferno ---
        coloured = cm.inferno(cam_np)[:, :, :3]          # (H, W, 3) in [0,1]
        coloured_uint8 = (coloured * 255).astype(np.uint8)

        # --- Blend 55% cam + 45% original ---
        orig_np = np.array(original_image.convert('RGB')).astype(np.float32)
        blend   = 0.55 * coloured_uint8.astype(np.float32) + 0.45 * orig_np
        blend   = np.clip(blend, 0, 255).astype(np.uint8)

        return Image.fromarray(blend, 'RGB')

    def _create_heatmap(self, probs, original_size):
        """Create confidence heatmap (max non-background probability)."""
        # Max probability for Head class
        max_prob = probs[1]  # (H, W) - Head class probability

        # Create heatmap using matplotlib colormap
        import matplotlib
        matplotlib.use('Agg')
        import matplotlib.cm as cm

        heatmap_colored = cm.jet(max_prob)[:, :, :3]  # (H, W, 3) in [0,1]
        heatmap_uint8 = (heatmap_colored * 255).astype(np.uint8)
        heatmap_img = Image.fromarray(heatmap_uint8, 'RGB')
        heatmap_img = heatmap_img.resize(original_size, Image.BILINEAR)
        return heatmap_img

    def _generate_explanation(self, detected_structures, class_scores):
        """Generate clinical explanation text."""
        if not detected_structures:
            return (
                "The fetal head was not clearly detected in this image. "
                "This may indicate the ultrasound plane does not capture the target structures, "
                "or the image quality may be insufficient for segmentation."
            )

        lines = [
            "🧠 **Fetal Head Segmentation Analysis**\n",
            "The AI model has identified the following structures in the ultrasound image:\n",
        ]

        structure_desc = {
            'Head': 'Fetal head circumference — the primary measurement region for prenatal development.',
        }

        for struct in detected_structures:
            conf = class_scores.get(struct, 0)
            desc = structure_desc.get(struct, '')
            lines.append(f"• **{struct}** (confidence: {conf:.1%}): {desc}")

        lines.append(
            "\n⚠️ *This is an AI-assisted analysis for research purposes only. "
            "Clinical decisions should always be made by qualified medical professionals.*"
        )

        return '\n'.join(lines)

    def _compute_head_circumference(
        self, pred_classes: np.ndarray, original_size: tuple
    ) -> dict:
        """
        Compute Head Circumference (HC) in mm using Ramanujan's ellipse approximation.

        Steps:
          1. Extract head-class binary mask (at 256x256 inference resolution).
          2. Find the largest contour of the head region.
          3. Fit a rotated ellipse to that contour -> semi-axes a (major), b (minor).
          4. Apply Ramanujan's formula:
               HC = pi * [3(a+b) - sqrt((3a+b)(a+3b))]
          5. Convert pixel HC -> mm using the HC18 pixel-spacing constant,
             scaled to the *original* image width.
          6. Classify as Normal / Abnormal against published clinical ranges.
        """
        # --- 1. Binary head mask (256x256 space) ---
        head_mask = (pred_classes == 1).astype(np.uint8)  # 1 = Head class

        if head_mask.sum() < 50:
            return {
                'hc_mm': None,
                'status': 'undetected',
                'message': 'Head region too small to compute circumference.',
                'normal_range_mm': None,
            }

        # --- 2. Find contours ---
        contours, _ = cv2.findContours(
            head_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE
        )
        if not contours:
            return {
                'hc_mm': None,
                'status': 'undetected',
                'message': 'No contour found in the head mask.',
                'normal_range_mm': None,
            }

        # Keep the largest contour
        largest = max(contours, key=cv2.contourArea)

        if len(largest) < 5:  # fitEllipse needs >= 5 points
            return {
                'hc_mm': None,
                'status': 'undetected',
                'message': 'Contour too small to fit ellipse.',
                'normal_range_mm': None,
            }

        # --- 3. Fit rotated ellipse ---
        # Returns ((cx,cy), (width, height), angle)
        (cx, cy), (ell_w, ell_h), angle = cv2.fitEllipse(largest)
        a_px = max(ell_w, ell_h) / 2.0   # semi-major axis in pixels (256-space)
        b_px = min(ell_w, ell_h) / 2.0   # semi-minor axis in pixels (256-space)

        # --- 4. Ramanujan's ellipse approximation ---
        #   HC = pi * [3(a+b) - sqrt((3a+b)(a+3b))]
        hc_px_256 = math.pi * (
            3 * (a_px + b_px)
            - math.sqrt((3 * a_px + b_px) * (a_px + 3 * b_px))
        )

        # --- 5. Convert pixels -> mm ---
        orig_w, orig_h = original_size
        # Scale from 256-space back to original image pixel space
        scale_to_original = orig_w / IMG_SIZE
        hc_px_original = hc_px_256 * scale_to_original

        # Pixel spacing at this image's original resolution
        px_spacing_mm = HC18_PIXEL_SPACING_MM * (HC18_NATIVE_SIZE / orig_w)
        hc_mm = hc_px_original * px_spacing_mm

        # --- 6. Clinical classification ---
        hc_cm = hc_mm / 10.0
        ga_estimated = self._estimate_ga_from_hc(hc_cm)
        status, normal_min, normal_max = self._classify_hc(hc_mm, ga_estimated)

        return {
            'hc_mm': round(hc_mm, 1),
            'hc_cm': round(hc_cm, 2),
            'semi_major_px': round(a_px, 1),
            'semi_minor_px': round(b_px, 1),
            'estimated_ga_weeks': ga_estimated,
            'status': status,
            'normal_range_mm': {
                'min': normal_min,
                'max': normal_max,
            } if normal_min is not None else None,
        }

    @staticmethod
    def _estimate_ga_from_hc(hc_cm: float) -> int:
        """
        Estimate gestational age (GA) in weeks from HC in cm.
        Uses lookup against the midpoint of HC_NORMAL_RANGES.
        """
        best_week = 20
        best_diff = float('inf')
        for week, (lo, hi) in HC_NORMAL_RANGES.items():
            mid_cm = (lo + hi) / 20.0   # midpoint in cm
            diff = abs(hc_cm - mid_cm)
            if diff < best_diff:
                best_diff = diff
                best_week = week
        return best_week

    @staticmethod
    def _classify_hc(hc_mm: float, ga_week: int) -> tuple:
        """
        Classify HC as normal / borderline / abnormal for the given GA week.
        Returns (status_str, min_mm, max_mm).
        """
        ref = HC_NORMAL_RANGES.get(ga_week)
        if ref is None:
            return ('unknown', None, None)
        lo, hi = ref
        if lo <= hc_mm <= hi:
            return ('normal', lo, hi)
        elif (lo - 5) <= hc_mm < lo or hi < hc_mm <= (hi + 5):
            return ('borderline', lo, hi)
        else:
            return ('abnormal', lo, hi)

    @staticmethod
    def _pil_to_base64(image: Image.Image) -> str:
        """Convert PIL Image to base64 string."""
        buffer = io.BytesIO()
        image.save(buffer, format='PNG')
        return base64.b64encode(buffer.getvalue()).decode('utf-8')


# Singleton instance
_predictor = None


def get_predictor() -> SegmentationPredictor:
    """Get or create the singleton predictor."""
    global _predictor
    if _predictor is None:
        model_path = Path(__file__).parent / "saved_models" / "model.pth"
        _predictor = SegmentationPredictor(model_path=model_path)
    return _predictor
