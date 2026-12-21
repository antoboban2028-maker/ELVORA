"""Data inspection, regression model selection/evaluation, and inference for ELVORA Price Prediction."""

import json
import math
from datetime import date, datetime, timezone
from pathlib import Path

import joblib
import numpy as np
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import ExtraTreesRegressor, RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import KFold, cross_validate, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from .models import HistoricalAuctionPrice

APP_DIR = Path(__file__).resolve().parent
DEFAULT_MODELS_DIR = APP_DIR / "models"
DEFAULT_MIN_RECORDS = 15
SUPPORTED_GRADES = ["Premium", "Standard", "Substandard", "Defects"]

NUMERIC_FEATURE_NAMES = [
    "quantity_kg",
    "moisture_pct",
    "month_sin",
    "month_cos",
]
CATEGORICAL_FEATURE_NAMES = ["grade", "location_norm"]
ALL_FEATURE_NAMES = NUMERIC_FEATURE_NAMES + CATEGORICAL_FEATURE_NAMES

_MODEL_CACHE = {"path": None, "mtime": None, "bundle": None}


class ModelNotTrainedError(RuntimeError):
    """Raised when price prediction inference is requested without a trained model artifact."""


def _normalize_location(raw: str) -> str:
    return " ".join((raw or "").strip().split()).lower() or "unspecified"


def _build_feature_row(
    quantity_kg: float,
    moisture_pct: float | None,
    month: int,
    grade: str,
    location: str,
    fallback_moisture: float,
) -> list:
    moist_val = float(moisture_pct) if moisture_pct is not None else float(fallback_moisture)
    angle = 2.0 * math.pi * (max(1, min(12, int(month))) / 12.0)
    return [
        float(quantity_kg),
        moist_val,
        math.sin(angle),
        math.cos(angle),
        str(grade),
        _normalize_location(location),
    ]


def _records_to_matrix(records: list[dict], fallback_moisture: float):
    rows = []
    targets = []
    for r in records:
        rows.append(
            _build_feature_row(
                quantity_kg=r["quantity_kg"],
                moisture_pct=r["moisture_pct"],
                month=r["auction_date"].month,
                grade=r["grade"],
                location=r["location"],
                fallback_moisture=fallback_moisture,
            )
        )
        targets.append(float(r["actual_price_per_kg"]))
    return np.array(rows, dtype=object), np.array(targets, dtype=float)


def _load_records_from_db() -> list[dict]:
    qs = HistoricalAuctionPrice.objects.order_by("auction_date", "id")
    rows = []
    for obj in qs:
        if float(obj.quantity_kg) <= 0 or float(obj.actual_price_per_kg) <= 0:
            continue
        rows.append({
            "id": obj.id,
            "auction_date": obj.auction_date,
            "grade": obj.grade,
            "location": obj.location.strip() or "Unspecified",
            "location_norm": _normalize_location(obj.location),
            "quantity_kg": float(obj.quantity_kg),
            "actual_price_per_kg": float(obj.actual_price_per_kg),
            "moisture_pct": float(obj.moisture_pct) if obj.moisture_pct is not None else None,
            "lot_reference": obj.lot_reference,
        })
    return rows


def inspect_historical_dataset(min_records: int = DEFAULT_MIN_RECORDS) -> dict:
    """Inspect stored historical auction records without fabricating missing data."""
    records = _load_records_from_db()
    total = len(records)

    grade_counts = {g: 0 for g in SUPPORTED_GRADES}
    locations = set()
    moisture_count = 0
    prices = []
    dates = []

    for r in records:
        if r["grade"] in grade_counts:
            grade_counts[r["grade"]] += 1
        locations.add(r["location"])
        if r["moisture_pct"] is not None:
            moisture_count += 1
        prices.append(r["actual_price_per_kg"])
        dates.append(r["auction_date"])

    unique_targets = len({round(p, 2) for p in prices})
    issues = []
    if total < min_records:
        issues.append(
            f"Only {total} historical auction price record(s) found; at least {min_records} verified records are required before training."
        )
    if total >= 2 and unique_targets < 2:
        issues.append(
            "Historical auction prices have zero variance; diverse price records are required for regression training."
        )

    return {
        "total_records": total,
        "min_required_records": min_records,
        "ready": len(issues) == 0,
        "issues": issues,
        "grade_counts": grade_counts,
        "unique_locations_count": len(locations),
        "locations": sorted(locations),
        "moisture_coverage_count": moisture_count,
        "date_range": {
            "min_date": str(min(dates)) if dates else None,
            "max_date": str(max(dates)) if dates else None,
        },
        "price_stats": {
            "min": round(min(prices), 2) if prices else None,
            "max": round(max(prices), 2) if prices else None,
            "mean": round(sum(prices) / len(prices), 2) if prices else None,
        },
    }


def _build_preprocessor():
    numeric_idx = list(range(len(NUMERIC_FEATURE_NAMES)))
    cat_idx = list(
        range(
            len(NUMERIC_FEATURE_NAMES),
            len(NUMERIC_FEATURE_NAMES) + len(CATEGORICAL_FEATURE_NAMES),
        )
    )
    return ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), numeric_idx),
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), cat_idx),
        ]
    )


def train_and_evaluate_price_model(
    models_dir: Path | None = None,
    min_records: int = DEFAULT_MIN_RECORDS,
) -> dict:
    """Inspect historical dataset, select best evaluated regressor, and save artifact + metrics."""
    out_dir = Path(models_dir) if models_dir else DEFAULT_MODELS_DIR
    inspection = inspect_historical_dataset(min_records=min_records)
    if not inspection["ready"]:
        raise ValueError(
            "Cannot train price prediction model: " + " ".join(inspection["issues"])
        )

    records = _load_records_from_db()
    indices = np.arange(len(records))
    grades_arr = np.array([r["grade"] for r in records])

    # Use stratified split across grades whenever every present grade has >= 2 samples
    # and the test fold can hold at least 1 row per present grade.
    unique_grades, counts = np.unique(grades_arr, return_counts=True)
    test_count = max(2, int(round(len(records) * 0.2)))
    can_stratify = bool(np.all(counts >= 2)) and test_count >= len(unique_grades)

    train_idx, test_idx = train_test_split(
        indices,
        test_size=0.2,
        random_state=42,
        stratify=grades_arr if can_stratify else None,
    )
    train_records = [records[i] for i in train_idx]
    test_records = [records[i] for i in test_idx]

    train_moist_values = [r["moisture_pct"] for r in train_records if r["moisture_pct"] is not None]
    has_moisture_in_train = len(train_moist_values) > 0
    fallback_moisture = float(np.median(train_moist_values)) if has_moisture_in_train else 11.0

    X_train, y_train = _records_to_matrix(train_records, fallback_moisture=fallback_moisture)
    X_test, y_test = _records_to_matrix(test_records, fallback_moisture=fallback_moisture)

    candidates = {
        "RandomForestRegressor": RandomForestRegressor(n_estimators=150, random_state=42),
        "ExtraTreesRegressor": ExtraTreesRegressor(n_estimators=150, random_state=42),
        "Ridge": Ridge(alpha=1.0),
    }

    n_splits = min(5, len(train_records))
    cv = KFold(n_splits=n_splits, shuffle=True, random_state=42) if n_splits >= 2 else None

    cv_results = {}
    best_name = "RandomForestRegressor"
    best_cv_mae = float("inf")

    for name, est in candidates.items():
        pipe = Pipeline([
            ("preprocessor", _build_preprocessor()),
            ("regressor", est),
        ])
        if cv is not None:
            scores = cross_validate(
                pipe,
                X_train,
                y_train,
                cv=cv,
                scoring={
                    "mae": "neg_mean_absolute_error",
                    "rmse": "neg_root_mean_squared_error",
                },
            )
            cv_mae = float(-np.mean(scores["test_mae"]))
            cv_rmse = float(-np.mean(scores["test_rmse"]))
        else:
            pipe.fit(X_train, y_train)
            tr_pred = pipe.predict(X_train)
            cv_mae = float(mean_absolute_error(y_train, tr_pred))
            cv_rmse = float(root_mean_squared_error(y_train, tr_pred))

        cv_results[name] = {
            "cv_mae": round(cv_mae, 2),
            "cv_rmse": round(cv_rmse, 2),
        }
        if cv_mae < best_cv_mae:
            best_cv_mae = cv_mae
            best_name = name

    winner_estimator = candidates[best_name]
    pipeline = Pipeline([
        ("preprocessor", _build_preprocessor()),
        ("regressor", winner_estimator),
    ])
    pipeline.fit(X_train, y_train)
    y_pred = pipeline.predict(X_test)

    mae = float(mean_absolute_error(y_test, y_pred))
    rmse = float(root_mean_squared_error(y_test, y_pred))
    r2 = float(r2_score(y_test, y_pred)) if len(y_test) >= 2 and float(np.std(y_test)) > 0 else None

    # Compute grouped feature importances across preprocessor output columns
    feature_names_out = pipeline.named_steps["preprocessor"].get_feature_names_out()
    reg = pipeline.named_steps["regressor"]
    if hasattr(reg, "feature_importances_"):
        raw_imp = np.asarray(reg.feature_importances_, dtype=float)
    else:
        raw_imp = np.abs(np.asarray(reg.coef_, dtype=float))
    imp_total = float(raw_imp.sum()) or 1.0
    grouped_imp = {
        "grade": 0.0,
        "location": 0.0,
        "quantity_kg": 0.0,
        "moisture_pct": 0.0,
        "seasonality": 0.0,
    }
    for fname, val in zip(feature_names_out, raw_imp):
        w = float(val) / imp_total
        if fname.startswith("num__x0"):
            grouped_imp["quantity_kg"] += w
        elif fname.startswith("num__x1"):
            grouped_imp["moisture_pct"] += w
        elif fname.startswith("num__x2") or fname.startswith("num__x3"):
            grouped_imp["seasonality"] += w
        elif fname.startswith("cat__x0"):
            grouped_imp["grade"] += w
        elif fname.startswith("cat__x1"):
            grouped_imp["location"] += w
    feature_importances = {
        k: round(v * 100.0, 1)
        for k, v in sorted(grouped_imp.items(), key=lambda kv: kv[1], reverse=True)
    }

    actual_vs_predicted = []
    for rec, actual, pred in zip(test_records, y_test, y_pred):
        actual_vs_predicted.append({
            "auction_date": str(rec["auction_date"]),
            "grade": rec["grade"],
            "location": rec["location"],
            "quantity_kg": rec["quantity_kg"],
            "moisture_pct": rec["moisture_pct"],
            "actual_price": round(float(actual), 2),
            "predicted_price": round(max(1.0, float(pred)), 2),
            "absolute_error": round(abs(float(actual) - float(pred)), 2),
        })

    # Per-grade and per-(grade, location) empirical summaries for runtime context
    grade_stats = {}
    for g in SUPPORTED_GRADES:
        g_rows = [r["actual_price_per_kg"] for r in records if r["grade"] == g]
        if g_rows:
            grade_stats[g] = {
                "count": len(g_rows),
                "mean": round(sum(g_rows) / len(g_rows), 2),
                "min": round(min(g_rows), 2),
                "max": round(max(g_rows), 2),
            }

    location_grade_stats = {}
    for r in records:
        key = f"{r['grade']}||{r['location_norm']}"
        bucket = location_grade_stats.setdefault(key, [])
        bucket.append(r["actual_price_per_kg"])
    location_grade_summary = {
        k: {"count": len(vals), "mean": round(sum(vals) / len(vals), 2)}
        for k, vals in location_grade_stats.items()
    }

    known_locations = {r["location_norm"]: r["location"] for r in records}
    top_location = max(
        set(r["location"] for r in records),
        key=lambda loc: sum(1 for r in records if r["location"] == loc),
    )

    out_dir.mkdir(parents=True, exist_ok=True)
    model_path = out_dir / "price_model.joblib"
    metadata_path = out_dir / "price_model_metadata.json"

    metadata = {
        "model_name": f"ELVORA Cardamom Price Predictor ({best_name})",
        "algorithm": best_name,
        "candidate_cv_results": cv_results,
        "cv_folds": n_splits,
        "features": ALL_FEATURE_NAMES,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "total_records": len(records),
        "train_size": len(train_records),
        "test_size": len(test_records),
        "stratified_by_grade": can_stratify,
        "has_moisture_in_train": has_moisture_in_train,
        "fallback_moisture_pct": round(fallback_moisture, 2),
        "median_quantity_kg": round(float(np.median([r["quantity_kg"] for r in records])), 2),
        "top_location": top_location,
        "mean_train_price": round(float(np.mean(y_train)), 2),
        "metrics": {
            "mae": round(mae, 2),
            "rmse": round(rmse, 2),
            "r2": round(r2, 4) if r2 is not None else None,
        },
        "feature_importances": feature_importances,
        "actual_vs_predicted": actual_vs_predicted,
    }

    joblib.dump(
        {
            "pipeline": pipeline,
            "metadata": metadata,
            "fallback_moisture": fallback_moisture,
            "has_moisture_in_train": has_moisture_in_train,
            "known_grades": sorted({r["grade"] for r in records}),
            "known_locations": known_locations,
            "grade_stats": grade_stats,
            "location_grade_summary": location_grade_summary,
        },
        model_path,
    )
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    # Reset in-memory cache so newly trained artifact loads cleanly
    _MODEL_CACHE.update({"path": None, "mtime": None, "bundle": None})

    return {
        "model_path": str(model_path),
        "metadata_path": str(metadata_path),
        "metadata": metadata,
    }


def _read_metadata(models_dir: Path | None = None) -> dict | None:
    m_dir = Path(models_dir) if models_dir else DEFAULT_MODELS_DIR
    meta_path = m_dir / "price_model_metadata.json"
    if meta_path.is_file():
        try:
            return json.loads(meta_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return None
    return None


def _load_model_bundle(models_dir: Path | None = None) -> dict:
    m_dir = Path(models_dir) if models_dir else DEFAULT_MODELS_DIR
    model_path = m_dir / "price_model.joblib"
    if not model_path.is_file():
        raise ModelNotTrainedError(
            "Price prediction model is not trained yet because sufficient historical auction records are required."
        )

    mtime = model_path.stat().st_mtime
    if (
        _MODEL_CACHE["bundle"] is not None
        and _MODEL_CACHE["path"] == str(model_path)
        and _MODEL_CACHE["mtime"] == mtime
    ):
        return _MODEL_CACHE["bundle"]

    bundle = joblib.load(model_path)
    _MODEL_CACHE.update({"path": str(model_path), "mtime": mtime, "bundle": bundle})
    return bundle


def get_price_model_status(
    models_dir: Path | None = None,
    min_records: int = DEFAULT_MIN_RECORDS,
) -> dict:
    m_dir = Path(models_dir) if models_dir else DEFAULT_MODELS_DIR
    model_path = m_dir / "price_model.joblib"
    model_trained = model_path.is_file()
    metadata = _read_metadata(m_dir) if model_trained else None
    dataset_status = inspect_historical_dataset(min_records=min_records)

    return {
        "model_trained": model_trained,
        "status": "trained" if model_trained else "untrained",
        "model_path": str(model_path),
        "model_info": metadata,
        "dataset_status": dataset_status,
        "message": (
            f"Trained {metadata.get('algorithm', 'Regression')} cardamom price model loaded ({metadata.get('total_records', '?')} historical records)."
            if model_trained and metadata
            else (
                "No trained cardamom price prediction model is available yet. "
                + " ".join(dataset_status["issues"])
            )
        ),
    }


def _compute_confidence_and_explanation(
    bundle: dict,
    grade: str,
    location: str,
    quantity_kg: float,
    moisture_pct: float | None,
    predicted_price: float,
    spread: float,
) -> tuple[dict, dict]:
    meta = bundle["metadata"]
    metrics = meta["metrics"]
    mean_price = max(1.0, float(meta.get("mean_train_price") or predicted_price))
    mae = float(metrics.get("mae") or 0.0)
    r2 = metrics.get("r2")
    total_records = int(meta.get("total_records") or 0)

    loc_norm = _normalize_location(location)
    location_seen = loc_norm in bundle["known_locations"]
    grade_seen = grade in bundle["known_grades"]
    grade_hist = bundle["grade_stats"].get(grade)
    loc_grade_hist = bundle["location_grade_summary"].get(f"{grade}||{loc_norm}")

    rel_err = min(0.5, mae / mean_price)
    score = 88.0 * (1.0 - rel_err)
    if r2 is not None and r2 < 0.5:
        score -= (0.5 - max(0.0, r2)) * 20.0

    caveats = []
    factors = []

    if total_records < 30:
        score -= 8.0
        caveats.append(
            f"Model was trained on a compact sample of {total_records} historical auction records; collecting more records will sharpen estimates."
        )

    if not grade_seen:
        score -= 18.0
        caveats.append(f"No historical training records exist yet for grade '{grade}'.")
    else:
        factors.append(
            f"Historical {grade} auctions average ₹{grade_hist['mean']}/kg across {grade_hist['count']} record(s) (range ₹{grade_hist['min']}–₹{grade_hist['max']}/kg)."
        )

    if not location_seen:
        score -= 14.0
        caveats.append(
            f"Location '{location}' was not seen in historical training records, so predictions rely more heavily on grade and batch weight."
        )
    elif loc_grade_hist:
        factors.append(
            f"{grade} lots in {bundle['known_locations'][loc_norm]} historically averaged ₹{loc_grade_hist['mean']}/kg ({loc_grade_hist['count']} record(s))."
        )
    else:
        factors.append(
            f"Market location '{bundle['known_locations'][loc_norm]}' appears in historical data for other grades."
        )

    if moisture_pct is None:
        score -= 7.0
        factors.append(
            f"Moisture percentage was not supplied; imputed using the training median ({bundle['fallback_moisture']:.1f}%)."
        )
    else:
        factors.append(
            f"Moisture content ({moisture_pct:.1f}%) and lot quantity ({quantity_kg:.1f} kg) were included in regression scoring."
        )

    top_imp = list(meta.get("feature_importances", {}).items())[:3]
    if top_imp:
        driver_str = ", ".join(f"{k.replace('_', ' ')} ({v}%)" for k, v in top_imp)
        factors.append(f"Primary model drivers on test evaluation: {driver_str}.")

    bounded_score = round(max(15.0, min(95.0, score)), 1)
    if bounded_score >= 75.0:
        label = "High"
    elif bounded_score >= 52.0:
        label = "Moderate"
    else:
        label = "Low"

    summary_text = (
        f"Estimated via {meta['algorithm']} evaluated across {total_records} verified auction records "
        f"(held-out MAE: ₹{metrics['mae']}/kg, RMSE: ₹{metrics['rmse']}/kg"
        + (f", R²: {metrics['r2']}" if metrics.get("r2") is not None else "")
        + f"). Predicted rate is ₹{predicted_price:.2f}/kg (±₹{spread:.2f}/kg expected spread)."
    )

    confidence = {
        "score": bounded_score,
        "label": label,
        "interval_half_width": round(spread, 2),
        "location_seen_in_training": location_seen,
        "grade_seen_in_training": grade_seen,
        "moisture_provided": moisture_pct is not None,
    }
    explanation = {
        "summary": summary_text,
        "factors": factors,
        "caveats": caveats,
    }
    return confidence, explanation


def predict_cardamom_price(
    grade: str,
    quantity_kg: float,
    location: str,
    moisture_pct: float | None = None,
    prediction_month: int | None = None,
    models_dir: Path | None = None,
) -> dict:
    """Predict price/kg, estimated total value, confidence, and explanation using the trained model."""
    bundle = _load_model_bundle(models_dir=models_dir)
    pipeline = bundle["pipeline"]
    meta = bundle["metadata"]
    month = int(prediction_month or date.today().month)

    row = np.array(
        [
            _build_feature_row(
                quantity_kg=quantity_kg,
                moisture_pct=moisture_pct,
                month=month,
                grade=grade,
                location=location,
                fallback_moisture=bundle["fallback_moisture"],
            )
        ],
        dtype=object,
    )

    raw_pred = float(pipeline.predict(row)[0])
    predicted_price = max(1.0, round(raw_pred, 2))

    transformed = pipeline.named_steps["preprocessor"].transform(row)
    reg = pipeline.named_steps["regressor"]
    test_rmse = float(meta["metrics"].get("rmse") or meta["metrics"].get("mae") or 50.0)
    if hasattr(reg, "estimators_"):
        tree_preds = np.array(
            [tree.predict(transformed)[0] for tree in reg.estimators_],
            dtype=float,
        )
        tree_std = float(np.std(tree_preds))
        spread = max(tree_std, test_rmse)
    else:
        spread = test_rmse

    interval_low = max(1.0, round(predicted_price - spread, 2))
    interval_high = round(predicted_price + spread, 2)
    total_value = round(predicted_price * float(quantity_kg), 2)

    confidence, explanation = _compute_confidence_and_explanation(
        bundle=bundle,
        grade=grade,
        location=location,
        quantity_kg=float(quantity_kg),
        moisture_pct=moisture_pct,
        predicted_price=predicted_price,
        spread=spread,
    )

    return {
        "model_trained": True,
        "grade": grade,
        "location": location.strip(),
        "quantity_kg": float(quantity_kg),
        "moisture_pct": float(moisture_pct) if moisture_pct is not None else None,
        "imputed_moisture_pct": (
            round(bundle["fallback_moisture"], 2) if moisture_pct is None else None
        ),
        "prediction_month": month,
        "predicted_price_per_kg": predicted_price,
        "estimated_total_value": total_value,
        "estimated_range": {
            "low": interval_low,
            "high": interval_high,
        },
        "confidence": confidence,
        "explanation": explanation,
        "model_info": meta,
    }


def predict_grade_benchmarks(
    location: str | None = None,
    quantity_kg: float | None = None,
    moisture_pct: float | None = None,
    models_dir: Path | None = None,
) -> dict | None:
    """Predict market benchmark prices across all 4 cardamom grades when a trained model exists."""
    try:
        bundle = _load_model_bundle(models_dir=models_dir)
    except ModelNotTrainedError:
        return None

    meta = bundle["metadata"]
    ref_location = (location or "").strip() or meta.get("top_location") or "Kumily, Idukki"
    ref_qty = float(quantity_kg) if quantity_kg and float(quantity_kg) > 0 else float(meta.get("median_quantity_kg") or 100.0)
    results = {}
    for grade in SUPPORTED_GRADES:
        res = predict_cardamom_price(
            grade=grade,
            quantity_kg=ref_qty,
            location=ref_location,
            moisture_pct=moisture_pct,
            models_dir=models_dir,
        )
        results[grade] = {
            "predicted_price_per_kg": res["predicted_price_per_kg"],
            "estimated_range": res["estimated_range"],
            "confidence_score": res["confidence"]["score"],
            "confidence_label": res["confidence"]["label"],
            "reference_location": ref_location,
            "reference_quantity_kg": ref_qty,
        }
    return results
