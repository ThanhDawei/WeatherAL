import base64
import io
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT_DIR / "data"
CV_DIR = DATA_DIR / "cv_samples"

if str(DATA_DIR) not in sys.path:
    sys.path.insert(0, str(DATA_DIR))

from generate_datasets import generate_all_cv_samples


def _img_to_base64(img: Image.Image) -> str:
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def _compute_boundary_band(gt_bool: np.ndarray, kernel_size: int = 7) -> np.ndarray:
    gt_img = Image.fromarray((gt_bool.astype(np.uint8) * 255), mode="L")
    dilated = np.array(gt_img.filter(ImageFilter.MaxFilter(kernel_size))) > 127
    eroded = np.array(gt_img.filter(ImageFilter.MinFilter(kernel_size))) > 127
    return dilated ^ eroded


def _run_spectral_detector(post_rgb: np.ndarray, threshold: float) -> np.ndarray:
    """
    Lightweight spectral water-index detector (NDWI-like blue/green vs red & brightness cues)
    used when testing interactive threshold sensitivity on post-disaster imagery.
    """
    r = post_rgb[:, :, 0].astype(np.float32)
    g = post_rgb[:, :, 1].astype(np.float32)
    b = post_rgb[:, :, 2].astype(np.float32)
    brightness = (r + g + b) / 3.0

    # Blue dominance + dark water body response - green vegetation penalty
    blue_dom = (b - r + 40.0) / 120.0
    darkness = np.clip((125.0 - brightness) / 95.0, 0.0, 1.0)
    canopy_penalty = np.clip((g - r - 10.0) / 40.0, 0.0, 1.0) * 0.7

    water_score = np.clip(0.55 * blue_dom + 0.45 * darkness - canopy_penalty, 0.0, 1.0)
    return (water_score >= threshold).astype(np.uint8)


def evaluate_masks(
    gt_bool: np.ndarray,
    pred_bool: np.ndarray,
    post_rgb: np.ndarray | None = None,
    characteristics: dict | None = None,
    buildings: list | None = None,
) -> dict:
    tp_mask = (pred_bool == 1) & (gt_bool == 1)
    fp_mask = (pred_bool == 1) & (gt_bool == 0)
    fn_mask = (pred_bool == 0) & (gt_bool == 1)
    tn_mask = (pred_bool == 0) & (gt_bool == 0)

    tp = int(tp_mask.sum())
    fp = int(fp_mask.sum())
    fn = int(fn_mask.sum())
    tn = int(tn_mask.sum())
    total = tp + fp + fn + tn

    union = tp + fp + fn
    iou = float(tp / union) if union > 0 else 1.0
    dice = float((2 * tp) / (2 * tp + fp + fn)) if (2 * tp + fp + fn) > 0 else 1.0
    precision = float(tp / (tp + fp)) if (tp + fp) > 0 else 1.0
    recall = float(tp / (tp + fn)) if (tp + fn) > 0 else 1.0
    pixel_acc = float((tp + tn) / total) if total > 0 else 1.0

    # Spatial boundary band analysis
    boundary_band = _compute_boundary_band(gt_bool == 1, kernel_size=7)
    fp_boundary = int((fp_mask & boundary_band).sum())
    fn_boundary = int((fn_mask & boundary_band).sum())
    fp_interior = max(0, fp - fp_boundary)
    fn_interior = max(0, fn - fn_boundary)

    # Root-cause attribution using RGB cues on post_disaster image
    fp_causes = {"shadow_or_dark_asphalt": 0, "boundary_over_dilation": fp_boundary, "other_false_alarm": 0}
    fn_causes = {"canopy_occlusion": 0, "turbid_muddy_water": 0, "boundary_under_segmentation": fn_boundary}

    if post_rgb is not None:
        r = post_rgb[:, :, 0].astype(np.int16)
        g = post_rgb[:, :, 1].astype(np.int16)
        b = post_rgb[:, :, 2].astype(np.int16)
        brightness = (r + g + b) / 3.0

        # Non-boundary FP analysis
        fp_non_b = fp_mask & (~boundary_band)
        dark_fp = int((fp_non_b & (brightness < 62)).sum())
        fp_causes["shadow_or_dark_asphalt"] = dark_fp
        fp_causes["other_false_alarm"] = max(0, fp_interior - dark_fp)

        # Non-boundary FN analysis
        fn_non_b = fn_mask & (~boundary_band)
        canopy_fn = int((fn_non_b & (g > r + 10) & (g > b + 6)).sum())
        turbid_fn = int((fn_non_b & (~((g > r + 10) & (g > b + 6))) & (r >= b - 5)).sum())
        fn_causes["canopy_occlusion"] = canopy_fn
        fn_causes["turbid_muddy_water"] = max(0, fn_interior - canopy_fn if turbid_fn == 0 else turbid_fn)
    else:
        fp_causes["other_false_alarm"] = fp_interior
        fn_causes["turbid_muddy_water"] = fn_interior

    # Determine primary human-readable causes
    primary_fp = (
        "Bóng đổ tòa nhà / Bóng mây & mặt đường tối (Shadow/Cloud Confusion)"
        if fp_causes["shadow_or_dark_asphalt"] >= fp_causes["boundary_over_dilation"]
        else "Lệch biên & phồng vùng phân đoạn (Boundary Over-Dilation)"
    )
    if fp == 0:
        primary_fp = "Không có dương tính giả đáng kể"

    if fn == 0:
        primary_fn = "Không bỏ sót vùng ngập đáng kể"
    elif fn_causes["canopy_occlusion"] >= max(fn_causes["turbid_muddy_water"], fn_causes["boundary_under_segmentation"]):
        primary_fn = "Tán cây che phủ mặt nước ngập bên dưới (Canopy Occlusion)"
    elif fn_causes["turbid_muddy_water"] >= fn_causes["boundary_under_segmentation"]:
        primary_fn = "Nước lũ đục mang phù sa phản xạ giống đất trống (Turbid Water FN)"
    else:
        primary_fn = "Lệch biên thu hẹp vùng ngập (Boundary Under-Segmentation)"

    # Building damage evaluation (xBD style)
    building_summary = {"total": 0, "damaged_gt": 0, "damaged_pred": 0, "agreement_accuracy": 1.0, "breakdown": {}}
    if buildings:
        gt_counts = {"no-damage": 0, "minor-damage": 0, "major-damage": 0, "destroyed": 0}
        correct = 0
        for b in buildings:
            x1, y1, x2, y2 = b["bbox"]
            gt_ov = float(gt_bool[y1:y2, x1:x2].mean())
            pred_ov = float(pred_bool[y1:y2, x1:x2].mean())
            gt_lvl = "destroyed" if gt_ov >= 0.70 else "major-damage" if gt_ov >= 0.35 else "minor-damage" if gt_ov >= 0.10 else "no-damage"
            pred_lvl = "destroyed" if pred_ov >= 0.70 else "major-damage" if pred_ov >= 0.35 else "minor-damage" if pred_ov >= 0.10 else "no-damage"
            gt_counts[gt_lvl] += 1
            if gt_lvl == pred_lvl:
                correct += 1
            if gt_lvl != "no-damage":
                building_summary["damaged_gt"] += 1
            if pred_lvl != "no-damage":
                building_summary["damaged_pred"] += 1
        building_summary["total"] = len(buildings)
        building_summary["agreement_accuracy"] = round(correct / len(buildings), 4)
        building_summary["breakdown"] = gt_counts

    # Error Overlay Visualization (TP=Emerald, FP=Crimson, FN=Amber)
    base_rgb = post_rgb.copy() if post_rgb is not None else np.zeros((gt_bool.shape[0], gt_bool.shape[1], 3), dtype=np.uint8) + 40
    overlay = base_rgb.astype(np.float32)
    alpha = 0.62
    overlay[tp_mask] = (1 - alpha) * overlay[tp_mask] + alpha * np.array([16, 185, 129])   # Green TP
    overlay[fp_mask] = (1 - 0.78) * overlay[fp_mask] + 0.78 * np.array([239, 68, 68])     # Red FP
    overlay[fn_mask] = (1 - 0.78) * overlay[fn_mask] + 0.78 * np.array([245, 158, 11])    # Amber FN
    overlay_img = Image.fromarray(np.clip(overlay, 0, 255).astype(np.uint8), mode="RGB")

    # Actionable recommendations based on Error Analysis
    recommendations = []
    if fp_causes["shadow_or_dark_asphalt"] > total * 0.015:
        recommendations.append("Kết hợp kênh cận hồng ngoại (NIR/SWIR) hoặc SAR Sentinel-1 để loại bỏ bóng đổ mây & bóng tòa nhà.")
    if fn_causes["canopy_occlusion"] > total * 0.015:
        recommendations.append("Bổ sung dữ liệu Radar xuyên tán (SAR VV/VH) & DEM địa hình để suy luận vùng ngập dưới tán cây.")
    if fn_causes["turbid_muddy_water"] > total * 0.015:
        recommendations.append("Fine-tune U-Net/DeepLabv3+ với augmentation độ đục phù sa hoặc dùng chỉ số MNDWI thay vì ngưỡng xanh lam.")
    if (fp_boundary + fn_boundary) > total * 0.025:
        recommendations.append("Áp dụng Focal + Dice/Lovasz Loss hoặc CRF hậu xử lý để làm sắc nét biên vùng ngập.")
    if not recommendations:
        recommendations.append("Detector đạt độ ổn định tốt trên vùng ảnh này; tiếp tục giám sát trên các tile nhiều mây.")

    return {
        "metrics": {
            "iou": round(iou, 4),
            "dice_f1": round(dice, 4),
            "precision": round(precision, 4),
            "recall": round(recall, 4),
            "pixel_accuracy": round(pixel_acc, 4),
            "flooded_area_gt_pct": round(float(gt_bool.mean() * 100), 2),
            "flooded_area_pred_pct": round(float(pred_bool.mean() * 100), 2),
        },
        "confusion_pixels": {"tp": tp, "fp": fp, "fn": fn, "tn": tn, "total": total},
        "error_analysis": {
            "fp_breakdown": fp_causes,
            "fn_breakdown": fn_causes,
            "primary_fp_cause": primary_fp,
            "primary_fn_cause": primary_fn,
            "boundary_error_share_pct": round(((fp_boundary + fn_boundary) / max(1, fp + fn)) * 100, 1),
            "recommendations": recommendations,
        },
        "building_damage": building_summary,
        "error_overlay_b64": _img_to_base64(overlay_img),
    }


class CvErrorAnalysisService:
    def __init__(self):
        if not CV_DIR.exists() or len(list(CV_DIR.glob("tile_*"))) == 0:
            generate_all_cv_samples()

    def list_samples(self) -> list[dict]:
        samples = []
        for tile_dir in sorted(CV_DIR.glob("tile_*")):
            meta_file = tile_dir / "metadata.json"
            if meta_file.exists():
                with open(meta_file, "r", encoding="utf-8") as f:
                    meta = json.load(f)
                samples.append({
                    "tile_id": meta["tile_id"],
                    "region_name": meta["region_name"],
                    "scenario_description": meta["scenario_description"],
                    "detector_name": meta["detector_name"],
                    "building_count": len(meta.get("buildings", [])),
                })
        return samples

    def evaluate_sample(self, tile_id: str, threshold: float | None = None) -> dict:
        tile_dir = CV_DIR / tile_id
        if not tile_dir.exists():
            raise FileNotFoundError(f"Tile '{tile_id}' not found.")

        with open(tile_dir / "metadata.json", "r", encoding="utf-8") as f:
            meta = json.load(f)

        pre_img = Image.open(tile_dir / "pre_disaster.png").convert("RGB")
        post_img = Image.open(tile_dir / "post_disaster.png").convert("RGB")
        gt_img = Image.open(tile_dir / "ground_truth_mask.png").convert("L")

        post_rgb = np.array(post_img)
        gt_bool = (np.array(gt_img) > 127).astype(np.uint8)

        if threshold is not None:
            pred_bool = _run_spectral_detector(post_rgb, float(threshold))
            pred_img = Image.fromarray((pred_bool * 255).astype(np.uint8), mode="L")
            detector_used = f"Interactive-NDWI-Threshold ({threshold:.2f})"
        else:
            pred_img = Image.open(tile_dir / "predicted_mask.png").convert("L")
            pred_bool = (np.array(pred_img) > 127).astype(np.uint8)
            detector_used = meta.get("detector_name", "NDWI-Spectral-Detector-v1")

        analysis = evaluate_masks(
            gt_bool=gt_bool,
            pred_bool=pred_bool,
            post_rgb=post_rgb,
            characteristics=meta.get("characteristics"),
            buildings=meta.get("buildings"),
        )

        return {
            "tile_id": meta["tile_id"],
            "region_name": meta["region_name"],
            "scenario_description": meta["scenario_description"],
            "detector_name": detector_used,
            "threshold_applied": threshold,
            "images": {
                "pre_disaster_b64": _img_to_base64(pre_img),
                "post_disaster_b64": _img_to_base64(post_img),
                "ground_truth_b64": _img_to_base64(gt_img),
                "predicted_mask_b64": _img_to_base64(pred_img),
                "error_overlay_b64": analysis["error_overlay_b64"],
            },
            **{k: v for k, v in analysis.items() if k != "error_overlay_b64"},
        }

    def analyze_batch(self) -> dict:
        samples = self.list_samples()
        results = []
        total_fp_causes = {"shadow_or_dark_asphalt": 0, "boundary_over_dilation": 0, "other_false_alarm": 0}
        total_fn_causes = {"canopy_occlusion": 0, "turbid_muddy_water": 0, "boundary_under_segmentation": 0}

        for s in samples:
            ev = self.evaluate_sample(s["tile_id"])
            results.append({
                "tile_id": ev["tile_id"],
                "region_name": ev["region_name"],
                "iou": ev["metrics"]["iou"],
                "dice_f1": ev["metrics"]["dice_f1"],
                "precision": ev["metrics"]["precision"],
                "recall": ev["metrics"]["recall"],
                "primary_fp_cause": ev["error_analysis"]["primary_fp_cause"],
                "primary_fn_cause": ev["error_analysis"]["primary_fn_cause"],
            })
            for k, v in ev["error_analysis"]["fp_breakdown"].items():
                total_fp_causes[k] = total_fp_causes.get(k, 0) + v
            for k, v in ev["error_analysis"]["fn_breakdown"].items():
                total_fn_causes[k] = total_fn_causes.get(k, 0) + v

        ious = [r["iou"] for r in results]
        dices = [r["dice_f1"] for r in results]
        return {
            "total_tiles": len(results),
            "mean_iou": round(float(np.mean(ious)), 4) if ious else 0.0,
            "mean_dice": round(float(np.mean(dices)), 4) if dices else 0.0,
            "best_tile": max(results, key=lambda r: r["iou"])["tile_id"] if results else None,
            "worst_tile": min(results, key=lambda r: r["iou"])["tile_id"] if results else None,
            "global_fp_causes": total_fp_causes,
            "global_fn_causes": total_fn_causes,
            "per_tile": results,
        }
