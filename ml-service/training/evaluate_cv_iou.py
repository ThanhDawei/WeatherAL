"""Standalone CLI script to run Computer Vision IoU & Error Analysis across all xBD-style tiles."""

import json
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.cv_evaluator import CvErrorAnalysisService


def main():
    svc = CvErrorAnalysisService()
    report = svc.analyze_batch()
    print(f"=== WeatherAL Satellite Flood CV Error Analysis (n={report['total_tiles']} tiles) ===")
    print(f"Mean IoU (mIoU): {report['mean_iou']:.4f} | Mean Dice: {report['mean_dice']:.4f}")
    print(f"Best Tile: {report['best_tile']} | Worst Tile: {report['worst_tile']}")
    print("\nPer-Tile Breakdown:")
    for t in report["per_tile"]:
        print(f"  - {t['tile_id']}: IoU={t['iou']:.4f}, Dice={t['dice_f1']:.4f}, P={t['precision']:.4f}, R={t['recall']:.4f}")
        print(f"      FP Cause: {t['primary_fp_cause']}")
        print(f"      FN Cause: {t['primary_fn_cause']}")

    out_file = ROOT_DIR / "models" / "cv_error_analysis_report.json"
    out_file.parent.mkdir(parents=True, exist_ok=True)
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(f"\nSaved full report to {out_file}")


if __name__ == "__main__":
    main()
