"""Dataset inspection and preparation utilities for ELVORA ML pipelines."""

import csv
from pathlib import Path
from PIL import Image, UnidentifiedImageError

ML_DIR = Path(__file__).resolve().parent
DATASETS_DIR = ML_DIR / "datasets"
IMAGE_DATASET_DIR = DATASETS_DIR / "cardamom_images"
PRICE_CSV_PATH = DATASETS_DIR / "price_history" / "cardamom_prices.csv"
MODELS_DIR = ML_DIR / "models"

GRADE_CLASSES = ["Premium", "Standard", "Substandard", "Defects"]
GRADE_DISPLAY_MAP = {
    "Premium": "Premium",
    "Standard": "Standard",
    "Substandard": "Substandard",
    "Defects": "Defects",
}
VALID_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}

DEFAULT_MIN_IMAGES_PER_CLASS = 10
DEFAULT_MIN_PRICE_RECORDS = 15


def normalize_grade_label(raw_grade: str) -> str:
    """Normalize stored grade strings into canonical 4-class categories where possible."""
    text = (raw_grade or "").strip()
    if not text:
        return "Unspecified"
    lower = text.lower()
    if "defects" in lower or "defect" in lower or "damaged" in lower or "rejected" in lower:
        return "Defects"
    if "substandard" in lower or "sub-standard" in lower or "ags" in lower or "superior" in lower or "grade c" in lower:
        return "Substandard"
    if "premium" in lower or "ageb" in lower or "extra bold" in lower or "grade a" in lower:
        return "Premium"
    if "standard" in lower or "agb" in lower or "grade b" in lower:
        return "Standard"
    return text


def inspect_image_dataset(
    dataset_dir: Path | None = None,
    min_per_class: int = DEFAULT_MIN_IMAGES_PER_CLASS,
):
    """Scan Premium, Standard, Substandard, and Defects directories and verify readable images."""
    root = Path(dataset_dir) if dataset_dir else IMAGE_DATASET_DIR
    class_counts = {}
    valid_samples = []
    invalid_files = []

    for idx, cls_name in enumerate(GRADE_CLASSES):
        cls_dir = root / cls_name
        count = 0
        if cls_dir.exists() and cls_dir.is_dir():
            for path in sorted(cls_dir.iterdir()):
                if not path.is_file() or path.suffix.lower() not in VALID_IMAGE_EXTS:
                    continue
                try:
                    with Image.open(path) as img:
                        img.verify()
                    valid_samples.append((str(path), idx, GRADE_DISPLAY_MAP[cls_name]))
                    count += 1
                except (UnidentifiedImageError, OSError, ValueError):
                    invalid_files.append(str(path))
        class_counts[GRADE_DISPLAY_MAP[cls_name]] = count

    total_images = sum(class_counts.values())
    missing_or_low_classes = [
        label for label, cnt in class_counts.items() if cnt < min_per_class
    ]
    ready = len(missing_or_low_classes) == 0 and total_images >= (
        min_per_class * len(GRADE_CLASSES)
    )

    return {
        "dataset_dir": str(root),
        "exists": root.exists(),
        "class_counts": class_counts,
        "total_images": total_images,
        "min_required_per_class": min_per_class,
        "missing_or_insufficient_classes": missing_or_low_classes,
        "invalid_files_count": len(invalid_files),
        "ready": ready,
        "samples": valid_samples,
    }


def extract_db_price_records():
    """Extract real lot and auction records from the Django ORM."""
    from lots.models import Lot

    records = []
    lots = (
        Lot.objects.select_related("farmer")
        .prefetch_related("bids")
        .order_by("created_at")
    )
    for lot in lots:
        top_bid = lot.bids.order_by("-amount", "-created_at").first()
        target_price = (
            float(lot.winning_bid)
            if lot.winning_bid is not None
            else float(top_bid.amount)
            if top_bid is not None
            else float(lot.price_per_kg)
        )
        if target_price <= 0 or float(lot.quantity) <= 0:
            continue

        records.append({
            "source": "database",
            "lot_id": lot.id,
            "lot_name": lot.lot_name,
            "grade": normalize_grade_label(lot.grade),
            "location": (lot.location or "").strip() or "Unspecified",
            "moisture": float(lot.moisture),
            "quantity": float(lot.quantity),
            "harvest_month": lot.harvest_date.month if lot.harvest_date else 1,
            "bid_count": lot.bids.count(),
            "expected_price_per_kg": float(lot.price_per_kg),
            "target_price_per_kg": target_price,
            "price_source": (
                "winning_bid"
                if lot.winning_bid is not None
                else "highest_bid"
                if top_bid is not None
                else "expected_price"
            ),
            "status": lot.status,
        })
    return records


def load_csv_price_records(csv_path: Path | None = None):
    """Load optional external historical CSV price records if supplied by the user."""
    path = Path(csv_path) if csv_path else PRICE_CSV_PATH
    if not path.exists() or not path.is_file():
        return []

    records = []
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            try:
                target = float(row.get("actual_price_per_kg") or row.get("price_per_kg") or 0)
                moisture = float(row.get("moisture") or 0)
                quantity = float(row.get("quantity") or 0)
            except (TypeError, ValueError):
                continue

            if target <= 0 or quantity <= 0 or moisture < 0 or moisture > 100:
                continue

            try:
                harvest_month = int(row.get("harvest_month") or 1)
                if not 1 <= harvest_month <= 12:
                    harvest_month = 1
            except (TypeError, ValueError):
                harvest_month = 1

            try:
                bid_count = max(0, int(row.get("bid_count") or 0))
            except (TypeError, ValueError):
                bid_count = 0

            try:
                expected = float(row.get("expected_price_per_kg") or target)
            except (TypeError, ValueError):
                expected = target

            records.append({
                "source": "csv",
                "lot_id": None,
                "lot_name": (row.get("lot_name") or "CSV Record").strip(),
                "grade": normalize_grade_label(row.get("grade") or ""),
                "location": (row.get("location") or "").strip() or "Unspecified",
                "moisture": moisture,
                "quantity": quantity,
                "harvest_month": harvest_month,
                "bid_count": bid_count,
                "expected_price_per_kg": expected,
                "target_price_per_kg": target,
                "price_source": "csv_historical",
                "status": "historical",
            })
    return records


def build_price_training_dataset(
    csv_path: Path | None = None,
    min_records: int = DEFAULT_MIN_PRICE_RECORDS,
    include_db: bool = True,
):
    """Combine real DB and optional CSV records and validate suitability for training."""
    records = []
    if include_db:
        records.extend(extract_db_price_records())
    records.extend(load_csv_price_records(csv_path))

    db_count = sum(1 for r in records if r["source"] == "database")
    csv_count = sum(1 for r in records if r["source"] == "csv")
    sold_or_bid_count = sum(
        1 for r in records if r["price_source"] in ("winning_bid", "highest_bid", "csv_historical")
    )

    unique_targets = len({round(r["target_price_per_kg"], 2) for r in records})
    reasons = []
    if len(records) < min_records:
        reasons.append(
            f"Only {len(records)} usable record(s) found; at least {min_records} required."
        )
    if len(records) >= 2 and unique_targets < 2:
        reasons.append("Target prices have zero variance; diverse price records are required.")

    return {
        "records": records,
        "total_records": len(records),
        "db_records_count": db_count,
        "csv_records_count": csv_count,
        "auction_backed_records_count": sold_or_bid_count,
        "min_required_records": min_records,
        "ready": len(reasons) == 0,
        "issues": reasons,
    }


if __name__ == "__main__":
    import os
    import sys

    backend_dir = ML_DIR.parent
    if str(backend_dir) not in sys.path:
        sys.path.insert(0, str(backend_dir))
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    import django

    django.setup()

    img_info = inspect_image_dataset()
    print("=== Image Dataset Inspection ===")
    print(f"Directory: {img_info['dataset_dir']}")
    print(f"Class counts: {img_info['class_counts']}")
    print(f"Ready for CNN training: {img_info['ready']}")
    if not img_info["ready"]:
        print(
            f"Missing/insufficient classes (need >= {img_info['min_required_per_class']} each): "
            f"{img_info['missing_or_insufficient_classes']}"
        )

    price_info = build_price_training_dataset()
    print("\n=== Price Dataset Inspection ===")
    print(f"Total records: {price_info['total_records']} (DB={price_info['db_records_count']}, CSV={price_info['csv_records_count']})")
    print(f"Ready for Random Forest training: {price_info['ready']}")
    if not price_info["ready"]:
        print("Issues:", "; ".join(price_info["issues"]))
