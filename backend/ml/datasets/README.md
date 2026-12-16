# ELVORA Machine Learning Datasets

This folder holds datasets used to train ELVORA's cardamom grading and price prediction models.
**No synthetic or fabricated records are included by default.**

---

## 1. Cardamom Image Classification Dataset (4 Classes)

Place labeled cardamom images inside `backend/ml/datasets/cardamom_images/` using the following folder structure:

```text
backend/ml/datasets/cardamom_images/
├── Premium/
│   ├── sample_001.jpg
│   └── ...
├── Standard/
│   ├── sample_001.jpg
│   └── ...
├── Substandard/
│   ├── sample_001.jpg
│   └── ...
└── Defects/
    ├── sample_001.jpg
    └── ...
```

### Requirements
- Supported image extensions: `.jpg`, `.jpeg`, `.png`, `.webp`
- Each class folder (`Premium`, `Standard`, `Substandard`, `Defects`) must contain at least **10 valid readable images** (40+ total minimum; 50+ per class recommended for reliable transfer learning).
- Class definitions:
  - `Premium`: High-quality bold green, uniform, well-dried cardamom pods (e.g., AGEB / 8mm+)
  - `Standard`: Good commercial-grade green cardamom pods (e.g., AGB / 7mm+)
  - `Substandard`: Smaller, paler, or unevenly sized pods (e.g., AGS / lower grade)
  - `Defects`: Split, shriveled, discolored, moldy, pest-damaged, or foreign-matter pods

### Training Command
```bash
venv\Scripts\python.exe backend\ml\train_grading_cnn.py
```
This trains a 4-class PyTorch `MobileNetV2` transfer-learning classifier (`224×224` RGB normalization, train/validation split), computes validation accuracy, per-class precision/recall/F1, and confusion matrix, and saves:
- `backend/ml/models/cardamom_grade_cnn.pt`
- `backend/ml/models/cardamom_grade_metadata.json`

### Dataset Source & Attribution
- **Primary Downloaded Dataset:** [`nizzad/CardamomQV-880`](https://huggingface.co/datasets/nizzad/CardamomQV-880) on Hugging Face (auto-downloaded and verified via `backend/ml/download_cardamom_dataset.py`).
- **Research Paper Citation:**
  > Ahamed Ahnaf, Mohamed Rafeek, A. R. M. Nizzad, and Nazaar Fathima Mafaza, *"Computer Vision Technique for Quality Grading of Cardamom Spice"*, 2025 International Research Conference on Smart Computing and Systems Engineering (SCSE), DOI: [10.1109/SCSE65633.2025.11031046](https://doi.org/10.1109/SCSE65633.2025.11031046).
- **Roboflow Alternative:** [`kunjuzs-workspace/cardamom-grader`](https://universe.roboflow.com/kunjuzs-workspace/cardamom-grader) is also supported via `backend/ml/import_roboflow_dataset.py` (using `--zip` or `ROBOFLOW_API_KEY`).
- **Preparation Notes:** Of the 880 downloaded `1440×1080` RGB images (220 per class), 3 exact SHA-256 duplicates were removed (`Standard/cardamomqv_standard_130.jpg`, `Substandard/cardamomqv_substandard_015.jpg`, and `Standard/cardamomqv_standard_110.jpg`), leaving 877 unique images (`Premium: 220`, `Standard: 218`, `Substandard: 219`, `Defects: 220`) excluded from Git via `.gitignore`. Note that `CardamomQV-880` captures single pods on uniform studio cloth with occasional adjacent-grade label overlap.

---

## 2. Historical Cardamom Price Dataset (Random Forest Regressor)

By default, `train_price_model.py` extracts historical lots and auction bids directly from ELVORA's Django database (`Lot` and `Bid` tables).

You may also place an optional CSV file at:
`backend/ml/datasets/price_history/cardamom_prices.csv`

### Required CSV Columns (if using an external CSV)
| Column | Type | Description |
| :--- | :--- | :--- |
| `grade` | string | Cardamom grade (`Premium`, `Standard`, `Substandard`, `Defects`) |
| `moisture` | float | Moisture percentage (`0` - `100`) |
| `quantity` | float | Lot weight in `kg` (`> 0`) |
| `location` | string | Market / growing region (e.g., `Kumily, Idukki`) |
| `harvest_month` | int (1-12) | Optional harvest month (`1` - `12`) |
| `bid_count` | int | Optional number of bids (`>= 0`) |
| `expected_price_per_kg` | float | Optional base expected price per kg |
| `actual_price_per_kg` | float | **Target variable** (`> 0`): final sold/auction price per kg |

### Minimum Dataset Guardrail
- At least **15 valid records** with positive prices are required before training is permitted (prevents overfitting/misleading metrics on tiny samples).

### Training Command
```bash
venv\Scripts\python.exe backend\ml\train_price_model.py
```
This trains a scikit-learn `RandomForestRegressor` pipeline, evaluates `MAE`, `RMSE`, and `R²` on a held-out test split, and saves:
- `backend/ml/models/cardamom_price_rf.joblib`
- `backend/ml/models/cardamom_price_metadata.json`
