"""Training script for ELVORA Cardamom Price Prediction (Random Forest Regressor)."""

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

ML_DIR = Path(__file__).resolve().parent
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from prepare_datasets import (  # noqa: E402
    DEFAULT_MIN_PRICE_RECORDS,
    MODELS_DIR,
    PRICE_CSV_PATH,
    build_price_training_dataset,
)

NUMERIC_FEATURES = [
    "moisture",
    "quantity",
    "harvest_month",
    "bid_count",
    "expected_price_per_kg",
]
CATEGORICAL_FEATURES = ["grade", "location", "price_source"]
ALL_FEATURES = NUMERIC_FEATURES + CATEGORICAL_FEATURES


def _records_to_matrix(records):
    """Convert structured lot/auction dicts into column-aligned numpy object array."""
    rows = []
    targets = []
    for r in records:
        rows.append([
            float(r["moisture"]),
            float(r["quantity"]),
            int(r["harvest_month"]),
            int(r["bid_count"]),
            float(r["expected_price_per_kg"]),
            str(r["grade"]),
            str(r["location"]),
            str(r["price_source"]),
        ])
        targets.append(float(r["target_price_per_kg"]))
    return np.array(rows, dtype=object), np.array(targets, dtype=float)


def train_price_model(
    csv_path: Path | None = None,
    models_dir: Path | None = None,
    min_records: int = DEFAULT_MIN_PRICE_RECORDS,
    include_db: bool = True,
    n_estimators: int = 150,
):
    out_dir = Path(models_dir) if models_dir else MODELS_DIR
    dataset = build_price_training_dataset(
        csv_path=csv_path,
        min_records=min_records,
        include_db=include_db,
    )

    if not dataset["ready"]:
        raise ValueError(
            "Insufficient or unsuitable dataset for Random Forest training: "
            + " ".join(dataset["issues"])
        )

    records = dataset["records"]
    indices = np.arange(len(records))
    train_idx, test_idx = train_test_split(
        indices, test_size=0.2, random_state=42
    )

    train_records = [records[i] for i in train_idx]
    test_records = [records[i] for i in test_idx]

    X_train, y_train = _records_to_matrix(train_records)
    X_test, y_test = _records_to_matrix(test_records)

    numeric_indices = list(range(len(NUMERIC_FEATURES)))
    cat_indices = list(
        range(len(NUMERIC_FEATURES), len(NUMERIC_FEATURES) + len(CATEGORICAL_FEATURES))
    )

    preprocessor = ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), numeric_indices),
            ("cat", OneHotEncoder(handle_unknown="ignore"), cat_indices),
        ]
    )

    pipeline = Pipeline(
        steps=[
            ("preprocessor", preprocessor),
            (
                "regressor",
                RandomForestRegressor(
                    n_estimators=n_estimators,
                    random_state=42,
                ),
            ),
        ]
    )

    pipeline.fit(X_train, y_train)
    y_pred = pipeline.predict(X_test)

    mae = float(mean_absolute_error(y_test, y_pred))
    rmse = float(root_mean_squared_error(y_test, y_pred))
    r2 = float(r2_score(y_test, y_pred)) if len(y_test) >= 2 else None

    actual_vs_predicted = []
    for rec, actual, pred in zip(test_records, y_test, y_pred):
        actual_vs_predicted.append({
            "lot_name": rec["lot_name"],
            "grade": rec["grade"],
            "location": rec["location"],
            "moisture": rec["moisture"],
            "quantity": rec["quantity"],
            "actual_price": round(float(actual), 2),
            "predicted_price": round(float(pred), 2),
            "absolute_error": round(abs(float(actual) - float(pred)), 2),
        })

    out_dir.mkdir(parents=True, exist_ok=True)
    model_path = out_dir / "cardamom_price_rf.joblib"
    metadata_path = out_dir / "cardamom_price_metadata.json"

    joblib.dump(
        {
            "pipeline": pipeline,
            "numeric_features": NUMERIC_FEATURES,
            "categorical_features": CATEGORICAL_FEATURES,
        },
        model_path,
    )

    metadata = {
        "model_name": "ELVORA Random Forest Price Regressor",
        "algorithm": "RandomForestRegressor",
        "n_estimators": n_estimators,
        "features": ALL_FEATURES,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "total_records": dataset["total_records"],
        "db_records_count": dataset["db_records_count"],
        "csv_records_count": dataset["csv_records_count"],
        "auction_backed_records_count": dataset["auction_backed_records_count"],
        "train_size": len(train_records),
        "test_size": len(test_records),
        "metrics": {
            "mae": round(mae, 2),
            "rmse": round(rmse, 2),
            "r2": round(r2, 4) if r2 is not None else None,
        },
        "actual_vs_predicted": actual_vs_predicted,
    }
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    return {
        "model_path": str(model_path),
        "metadata_path": str(metadata_path),
        "metadata": metadata,
    }


if __name__ == "__main__":
    import os

    backend_dir = ML_DIR.parent
    if str(backend_dir) not in sys.path:
        sys.path.insert(0, str(backend_dir))
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    import django

    django.setup()

    parser = argparse.ArgumentParser(description="Train ELVORA Random Forest Price Model")
    parser.add_argument("--csv-path", type=str, default=str(PRICE_CSV_PATH))
    parser.add_argument("--models-dir", type=str, default=None)
    parser.add_argument("--min-records", type=int, default=DEFAULT_MIN_PRICE_RECORDS)
    parser.add_argument("--no-db", action="store_true")
    args = parser.parse_args()

    try:
        result = train_price_model(
            csv_path=Path(args.csv_path) if args.csv_path else None,
            models_dir=Path(args.models_dir) if args.models_dir else None,
            min_records=args.min_records,
            include_db=not args.no_db,
        )
        print("Random Forest training completed successfully:")
        print(json.dumps(result["metadata"], indent=2))
    except ValueError as exc:
        print(f"Training aborted: {exc}", file=sys.stderr)
        sys.exit(1)
