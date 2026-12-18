"""Model loading and inference helpers for ELVORA grading and price ML models."""

import json
from pathlib import Path

from .ood import (
    SUPPORTED_INPUT_SCOPE,
    evaluate_ood,
    extract_mobilenet_features,
    load_ood_bundle,
    validate_and_prepare_image,
)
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
_OOD_CACHE = {"path": None, "mtime": None, "bundle": None}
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
    ood_enabled = (m_dir / "cardamom_grade_ood.npz").is_file()

    supported_classes = [GRADE_DISPLAY_MAP[c] for c in GRADE_CLASSES]

    return {
        "model_trained": model_trained,
        "status": "trained" if model_trained else "untrained",
        "supported_classes": supported_classes,
        "ood_detection_enabled": ood_enabled,
        "supported_input_scope": SUPPORTED_INPUT_SCOPE,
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


def _load_ood_reference(models_dir: Path | None = None):
    m_dir = Path(models_dir) if models_dir else MODELS_DIR
    ood_path = m_dir / "cardamom_grade_ood.npz"
    if not ood_path.is_file():
        return None
    mtime = ood_path.stat().st_mtime
    if (
        _OOD_CACHE["bundle"] is not None
        and _OOD_CACHE["path"] == str(ood_path)
        and _OOD_CACHE["mtime"] == mtime
    ):
        return _OOD_CACHE["bundle"]

    bundle = load_ood_bundle(ood_path)
    _OOD_CACHE.update({
        "path": str(ood_path),
        "mtime": mtime,
        "bundle": bundle,
    })
    return bundle


def predict_cardamom_grade(image_file, models_dir: Path | None = None):
    from torchvision import transforms

    rgb, image_meta = validate_and_prepare_image(image_file)
    model, classes, input_size = _load_grading_model(models_dir=models_dir)
    ood_bundle = _load_ood_reference(models_dir=models_dir)

    preprocess = transforms.Compose([
        transforms.Resize((input_size, input_size)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])
    feats, _, probs_arr = extract_mobilenet_features(model, preprocess, [rgb])
    probs = probs_arr[0].tolist()

    ood_result = evaluate_ood(feats[0], probs_arr[0], ood_bundle)
    supported = ood_result["supported"]

    best_idx = max(range(len(probs)), key=lambda i: probs[i])
    predicted_grade = classes[best_idx] if supported else None
    confidence_pct = round(probs[best_idx] * 100.0, 2) if supported else None
    class_probabilities = (
        {cls_name: round(prob * 100.0, 2) for cls_name, prob in zip(classes, probs)}
        if supported
        else None
    )

    m_dir = Path(models_dir) if models_dir else MODELS_DIR
    metadata = _read_metadata(m_dir / "cardamom_grade_metadata.json")

    return {
        "model_trained": True,
        "supported": supported,
        "is_out_of_distribution": ood_result["is_out_of_distribution"],
        "prediction_reliable": supported,
        "warning": ood_result["warning"],
        "ood_reasons": ood_result["ood_reasons"],
        "supported_input_scope": SUPPORTED_INPUT_SCOPE,
        "ood_metrics": ood_result["ood_metrics"],
        "predicted_grade": predicted_grade,
        "confidence": confidence_pct,
        "class_probabilities": class_probabilities,
        "image_dimensions": {
            "width": image_meta["width"],
            "height": image_meta["height"],
        },
        "exif_orientation": image_meta["exif_orientation"],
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
