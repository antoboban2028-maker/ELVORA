"""Model loading and inference helpers for ELVORA grading and price ML models."""

import json
from pathlib import Path
from PIL import Image, UnidentifiedImageError

from .prepare_datasets import (
    DEFAULT_MIN_IMAGES_PER_CLASS,
    DEFAULT_MIN_PRICE_RECORDS,
    GRADE_CLASSES,
    GRADE_DISPLAY_MAP,
    IMAGE_DATASET_DIR,
    MODELS_DIR,
    PRICE_CSV_PATH,
    build_price_training_dataset,
    inspect_image_dataset,
    normalize_grade_label,
)


class ModelNotTrainedError(RuntimeError):
    """Raised when a requested ML model artifact has not been trained yet."""


_GRADING_CACHE = {"path": None, "mtime": None, "model": None, "classes": None, "input_size": 224}
_PRICE_CACHE = {"path": None, "mtime": None, "bundle": None}


def _read_metadata(meta_path: Path):
    if meta_path.exists() and meta_path.is_file():
        try:
            return json.loads(meta_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return None
    return None


def get_grading_model_status(
    models_dir: Path | None = None,
    dataset_dir: Path | None = None,
):
    m_dir = Path(models_dir) if models_dir else MODELS_DIR
    model_path = m_dir / "cardamom_grade_cnn.pt"
    meta_path = m_dir / "cardamom_grade_metadata.json"

    ds_info = inspect_image_dataset(
        dataset_dir=dataset_dir or IMAGE_DATASET_DIR,
        min_per_class=DEFAULT_MIN_IMAGES_PER_CLASS,
    )
    dataset_status = {
        "dataset_dir": ds_info["dataset_dir"],
        "class_counts": ds_info["class_counts"],
        "total_images": ds_info["total_images"],
        "min_required_per_class": ds_info["min_required_per_class"],
        "missing_or_insufficient_classes": ds_info["missing_or_insufficient_classes"],
        "ready": ds_info["ready"],
    }

    metadata = _read_metadata(meta_path)
    model_trained = model_path.exists() and model_path.is_file()

    supported_classes = [GRADE_DISPLAY_MAP[c] for c in GRADE_CLASSES]

    return {
        "model_trained": model_trained,
        "status": "trained" if model_trained else "untrained",
        "supported_classes": supported_classes,
        "model_path": str(model_path),
        "model_info": metadata if model_trained else None,
        "dataset_status": dataset_status,
        "training_command": "python backend/ml/train_grading_cnn.py",
        "message": (
            "Trained 4-class MobileNetV2 cardamom grading model is loaded and ready."
            if model_trained
            else (
                "No trained cardamom image classification model is available yet. "
                "Add labeled images into Premium, Standard, Substandard, and Defects "
                "folders and run backend/ml/train_grading_cnn.py."
            )
        ),
    }


def _load_grading_model(models_dir: Path | None = None):
    import torch
    from .train_grading_cnn import build_mobilenet_v2

    m_dir = Path(models_dir) if models_dir else MODELS_DIR
    model_path = m_dir / "cardamom_grade_cnn.pt"
    if not model_path.exists():
        raise ModelNotTrainedError(
            "No trained cardamom grading CNN model found. Please provide a labeled "
            "dataset (Premium, Standard, Substandard, Defects) and run train_grading_cnn.py."
        )

    mtime = model_path.stat().st_mtime
    if (
        _GRADING_CACHE["model"] is not None
        and _GRADING_CACHE["path"] == str(model_path)
        and _GRADING_CACHE["mtime"] == mtime
    ):
        return (
            _GRADING_CACHE["model"],
            _GRADING_CACHE["classes"],
            _GRADING_CACHE["input_size"],
        )

    checkpoint = torch.load(model_path, map_location="cpu", weights_only=True)
    classes = checkpoint.get("classes") or [c.replace("_", " ") for c in GRADE_CLASSES]
    input_size = int(checkpoint.get("input_size", 224))

    model, _ = build_mobilenet_v2(num_classes=len(classes), use_pretrained=False)
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()

    _GRADING_CACHE.update({
        "path": str(model_path),
        "mtime": mtime,
        "model": model,
        "classes": classes,
        "input_size": input_size,
    })
    return model, classes, input_size


def predict_cardamom_grade(image_file, models_dir: Path | None = None):
    import torch
    from torchvision import transforms

    try:
        img = Image.open(image_file)
        orig_width, orig_height = img.size
        rgb = img.convert("RGB")
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise ValueError(
            "Invalid or corrupted image file. Please upload a valid JPG, PNG, or WEBP image."
        ) from exc

    model, classes, input_size = _load_grading_model(models_dir=models_dir)

    preprocess = transforms.Compose([
        transforms.Resize((input_size, input_size)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])
    tensor = preprocess(rgb).unsqueeze(0)

    with torch.no_grad():
        logits = model(tensor)
        probs = torch.softmax(logits, dim=1)[0].tolist()

    best_idx = max(range(len(probs)), key=lambda i: probs[i])
    predicted_grade = classes[best_idx]
    confidence_pct = round(probs[best_idx] * 100.0, 2)

    class_probabilities = {
        cls_name: round(prob * 100.0, 2)
        for cls_name, prob in zip(classes, probs)
    }

    m_dir = Path(models_dir) if models_dir else MODELS_DIR
    metadata = _read_metadata(m_dir / "cardamom_grade_metadata.json")

    return {
        "model_trained": True,
        "predicted_grade": predicted_grade,
        "confidence": confidence_pct,
        "class_probabilities": class_probabilities,
        "image_dimensions": {"width": orig_width, "height": orig_height},
        "model_info": metadata,
    }


def get_price_model_status(
    models_dir: Path | None = None,
    csv_path: Path | None = None,
):
    m_dir = Path(models_dir) if models_dir else MODELS_DIR
    model_path = m_dir / "cardamom_price_rf.joblib"
    meta_path = m_dir / "cardamom_price_metadata.json"

    ds_info = build_price_training_dataset(
        csv_path=csv_path or PRICE_CSV_PATH,
        min_records=DEFAULT_MIN_PRICE_RECORDS,
    )
    dataset_status = {
        "total_records": ds_info["total_records"],
        "db_records_count": ds_info["db_records_count"],
        "csv_records_count": ds_info["csv_records_count"],
        "auction_backed_records_count": ds_info["auction_backed_records_count"],
        "min_required_records": ds_info["min_required_records"],
        "ready": ds_info["ready"],
        "issues": ds_info["issues"],
    }

    metadata = _read_metadata(meta_path)
    model_trained = model_path.exists() and model_path.is_file()

    return {
        "model_trained": model_trained,
        "status": "trained" if model_trained else "untrained",
        "model_path": str(model_path),
        "model_info": metadata if model_trained else None,
        "dataset_status": dataset_status,
        "training_command": "python backend/ml/train_price_model.py",
        "message": (
            "Trained Random Forest price regression model is loaded and ready."
            if model_trained
            else (
                "Random Forest price prediction model is not trained yet because "
                "available historical lot/auction data is insufficient. "
                + " ".join(ds_info["issues"])
            )
        ),
    }


def _load_price_model(models_dir: Path | None = None):
    import joblib

    m_dir = Path(models_dir) if models_dir else MODELS_DIR
    model_path = m_dir / "cardamom_price_rf.joblib"
    if not model_path.exists():
        raise ModelNotTrainedError(
            "Random Forest price model is not trained yet due to insufficient "
            "historical dataset records. Collect at least 15 records and run "
            "train_price_model.py."
        )

    mtime = model_path.stat().st_mtime
    if (
        _PRICE_CACHE["bundle"] is not None
        and _PRICE_CACHE["path"] == str(model_path)
        and _PRICE_CACHE["mtime"] == mtime
    ):
        return _PRICE_CACHE["bundle"]

    bundle = joblib.load(model_path)
    _PRICE_CACHE.update({
        "path": str(model_path),
        "mtime": mtime,
        "bundle": bundle,
    })
    return bundle


def predict_cardamom_price(features: dict, models_dir: Path | None = None):
    import numpy as np

    bundle = _load_price_model(models_dir=models_dir)
    pipeline = bundle["pipeline"]

    moisture = float(features["moisture"])
    quantity = float(features["quantity"])
    harvest_month = int(features.get("harvest_month") or 1)
    bid_count = int(features.get("bid_count") or 0)
    expected_price = float(features["expected_price_per_kg"])
    grade = normalize_grade_label(features.get("grade") or "")
    location = (features.get("location") or "").strip() or "Unspecified"
    price_source = (features.get("price_source") or "").strip() or "winning_bid"

    row = np.array(
        [[
            moisture,
            quantity,
            harvest_month,
            bid_count,
            expected_price,
            grade,
            location,
            price_source,
        ]],
        dtype=object,
    )

    predicted_price = float(pipeline.predict(row)[0])

    # Compute tree-level prediction spread from the Random Forest ensemble
    transformed = pipeline.named_steps["preprocessor"].transform(row)
    tree_preds = np.array(
        [tree.predict(transformed)[0] for tree in pipeline.named_steps["regressor"].estimators_],
        dtype=float,
    )
    std_dev = float(np.std(tree_preds))
    interval_low = max(1.0, predicted_price - std_dev)
    interval_high = predicted_price + std_dev

    m_dir = Path(models_dir) if models_dir else MODELS_DIR
    metadata = _read_metadata(m_dir / "cardamom_price_metadata.json")

    return {
        "model_trained": True,
        "predicted_price_per_kg": round(predicted_price, 2),
        "estimated_range": {
            "low": round(interval_low, 2),
            "high": round(interval_high, 2),
        },
        "estimated_total_value": round(predicted_price * quantity, 2),
        "normalized_grade": grade,
        "model_info": metadata,
    }
