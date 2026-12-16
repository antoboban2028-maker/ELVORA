"""Convert a Roboflow cardamom-grader export (YOLOv8, COCO JSON, or Folder) into ELVORA's 4-class locally trainable folder format."""

import argparse
import json
import os
import re
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path
from PIL import Image, UnidentifiedImageError

ML_DIR = Path(__file__).resolve().parent
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from prepare_datasets import IMAGE_DATASET_DIR, VALID_IMAGE_EXTS, inspect_image_dataset  # noqa: E402

CLASS_ALIASES = {
    "premium": "Premium",
    "standard": "Standard",
    "substandard": "Substandard",
    "sub-standard": "Substandard",
    "defects": "Defects",
    "defect": "Defects",
    "defective": "Defects",
}


def map_roboflow_class(raw_name: str) -> str | None:
    key = (raw_name or "").strip().lower()
    return CLASS_ALIASES.get(key)


def _parse_data_yaml_names(yaml_path: Path) -> list[str]:
    """Parse class names from a YOLOv8 data.yaml without requiring PyYAML."""
    text = yaml_path.read_text(encoding="utf-8")

    # Inline list: names: ['Defective', 'Premium', 'Standard', 'Substandard']
    inline_match = re.search(r"names\s*:\s*\[([^\]]+)\]", text)
    if inline_match:
        items = [
            item.strip().strip("'\"")
            for item in inline_match.group(1).split(",")
            if item.strip()
        ]
        return items

    # YAML block list under `names:`
    lines = text.splitlines()
    names = []
    in_names = False
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if re.match(r"^names\s*:", stripped):
            in_names = True
            continue
        if in_names:
            if stripped.startswith("-"):
                names.append(stripped.lstrip("-").strip().strip("'\""))
            elif re.match(r"^\d+\s*:", stripped):
                _, val = stripped.split(":", 1)
                names.append(val.strip().strip("'\""))
            elif ":" in stripped:
                break
    return names


def _crop_and_save(
    img: Image.Image,
    box_xyxy: tuple[int, int, int, int],
    target_class: str,
    dest_root: Path,
    stem: str,
    idx: int,
    min_crop_size: int = 16,
) -> bool:
    x1, y1, x2, y2 = box_xyxy
    w, h = img.size
    x1 = max(0, min(w - 1, x1))
    y1 = max(0, min(h - 1, y1))
    x2 = max(0, min(w, x2))
    y2 = max(0, min(h, y2))

    if (x2 - x1) < min_crop_size or (y2 - y1) < min_crop_size:
        return False

    crop = img.crop((x1, y1, x2, y2)).convert("RGB")
    out_dir = dest_root / target_class
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"{stem}_crop_{idx}.jpg"
    crop.save(out_path, format="JPEG", quality=95)
    return True


def _import_yolo_dataset(root_dir: Path, dest_root: Path) -> dict:
    yaml_files = list(root_dir.rglob("data.yaml"))
    if not yaml_files:
        return {}

    yaml_path = yaml_files[0]
    base_dir = yaml_path.parent
    raw_names = _parse_data_yaml_names(yaml_path)
    if not raw_names:
        raise ValueError(f"Could not parse class names from {yaml_path}")

    counts = {"Premium": 0, "Standard": 0, "Substandard": 0, "Defects": 0}
    skipped = 0

    for label_path in sorted(base_dir.rglob("*.txt")):
        if label_path.parent.name.lower() != "labels":
            continue
        images_dir = label_path.parent.parent / "images"
        if not images_dir.exists():
            continue

        img_path = None
        for ext in VALID_IMAGE_EXTS:
            candidate = images_dir / f"{label_path.stem}{ext}"
            if candidate.exists():
                img_path = candidate
                break
        if img_path is None:
            continue

        try:
            with Image.open(img_path) as img:
                img_w, img_h = img.size
                lines = label_path.read_text(encoding="utf-8").splitlines()
                for idx, line in enumerate(lines):
                    parts = line.strip().split()
                    if len(parts) < 5:
                        continue
                    cls_id = int(float(parts[0]))
                    if not (0 <= cls_id < len(raw_names)):
                        skipped += 1
                        continue
                    mapped = map_roboflow_class(raw_names[cls_id])
                    if not mapped:
                        skipped += 1
                        continue

                    xc, yc, bw, bh = map(float, parts[1:5])
                    x1 = int((xc - bw / 2.0) * img_w)
                    y1 = int((yc - bh / 2.0) * img_h)
                    x2 = int((xc + bw / 2.0) * img_w)
                    y2 = int((yc + bh / 2.0) * img_h)

                    split_prefix = label_path.parent.parent.name
                    stem = f"{split_prefix}_{label_path.stem}"
                    if _crop_and_save(img, (x1, y1, x2, y2), mapped, dest_root, stem, idx):
                        counts[mapped] += 1
                    else:
                        skipped += 1
        except (UnidentifiedImageError, OSError, ValueError):
            skipped += 1

    return {"format": "yolo_object_detection_cropped", "counts": counts, "skipped": skipped}


def _import_coco_dataset(root_dir: Path, dest_root: Path) -> dict:
    coco_files = list(root_dir.rglob("_annotations.coco.json"))
    if not coco_files:
        return {}

    counts = {"Premium": 0, "Standard": 0, "Substandard": 0, "Defects": 0}
    skipped = 0

    for coco_path in sorted(coco_files):
        data = json.loads(coco_path.read_text(encoding="utf-8"))
        cat_map = {
            c["id"]: map_roboflow_class(c["name"])
            for c in data.get("categories", [])
        }
        img_map = {im["id"]: im for im in data.get("images", [])}

        anns_by_img = {}
        for ann in data.get("annotations", []):
            anns_by_img.setdefault(ann["image_id"], []).append(ann)

        split_dir = coco_path.parent
        for img_id, anns in anns_by_img.items():
            im_meta = img_map.get(img_id)
            if not im_meta:
                continue
            img_path = split_dir / im_meta["file_name"]
            if not img_path.exists():
                continue
            try:
                with Image.open(img_path) as img:
                    for idx, ann in enumerate(anns):
                        mapped = cat_map.get(ann.get("category_id"))
                        bbox = ann.get("bbox")
                        if not mapped or not bbox or len(bbox) < 4:
                            skipped += 1
                            continue
                        x, y, bw, bh = map(float, bbox[:4])
                        box = (int(x), int(y), int(x + bw), int(y + bh))
                        stem = f"{split_dir.name}_{img_path.stem}"
                        if _crop_and_save(img, box, mapped, dest_root, stem, idx):
                            counts[mapped] += 1
                        else:
                            skipped += 1
            except (UnidentifiedImageError, OSError, ValueError):
                skipped += 1

    return {"format": "coco_object_detection_cropped", "counts": counts, "skipped": skipped}


def _import_folder_dataset(root_dir: Path, dest_root: Path) -> dict:
    counts = {"Premium": 0, "Standard": 0, "Substandard": 0, "Defects": 0}
    found_any = False

    for path in sorted(root_dir.rglob("*")):
        if not path.is_file() or path.suffix.lower() not in VALID_IMAGE_EXTS:
            continue
        mapped = map_roboflow_class(path.parent.name)
        if not mapped:
            continue
        found_any = True
        try:
            with Image.open(path) as img:
                img.verify()
            out_dir = dest_root / mapped
            out_dir.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, out_dir / f"{path.parent.parent.name}_{path.name}")
            counts[mapped] += 1
        except (UnidentifiedImageError, OSError, ValueError):
            continue

    if not found_any:
        return {}
    return {"format": "classification_folders", "counts": counts, "skipped": 0}


def convert_roboflow_export(
    source_path: Path,
    dest_dir: Path | None = None,
    clean_dest: bool = False,
) -> dict:
    """Convert a downloaded Roboflow zip or directory into ELVORA's 4-class folders."""
    src = Path(source_path)
    if not src.exists():
        raise FileNotFoundError(f"Source path not found: {src}")

    dest = Path(dest_dir) if dest_dir else IMAGE_DATASET_DIR
    if clean_dest and dest.exists():
        for cls_name in ("Premium", "Standard", "Substandard", "Defects"):
            cls_path = dest / cls_name
            if cls_path.exists():
                shutil.rmtree(cls_path)

    for cls_name in ("Premium", "Standard", "Substandard", "Defects"):
        (dest / cls_name).mkdir(parents=True, exist_ok=True)

    if src.is_file() and src.suffix.lower() == ".zip":
        with tempfile.TemporaryDirectory() as tmp_dir:
            with zipfile.ZipFile(src, "r") as zf:
                zf.extractall(tmp_dir)
            return _dispatch_convert(Path(tmp_dir), dest)
    if src.is_dir():
        return _dispatch_convert(src, dest)
    raise ValueError("Source must be a .zip file or an extracted dataset directory.")


def _dispatch_convert(root_dir: Path, dest: Path) -> dict:
    result = _import_yolo_dataset(root_dir, dest)
    if not result:
        result = _import_coco_dataset(root_dir, dest)
    if not result:
        result = _import_folder_dataset(root_dir, dest)
    if not result:
        raise ValueError(
            "Unrecognized Roboflow dataset layout. Export as YOLOv8, COCO JSON, or Folder Structure."
        )

    inspection = inspect_image_dataset(dest)
    return {**result, "inspection": inspection}


def download_and_import_from_roboflow(
    api_key: str,
    workspace: str = "kunjuzs-workspace",
    project_slug: str = "cardamom-grader",
    version_num: int | None = None,
    export_format: str = "yolov8",
    dest_dir: Path | None = None,
    clean_dest: bool = False,
) -> dict:
    try:
        from roboflow import Roboflow
    except ImportError as exc:
        raise ImportError(
            "The 'roboflow' package is not installed. Run `pip install roboflow` or pass `--zip <export.zip>`."
        ) from exc

    rf = Roboflow(api_key=api_key)
    project = rf.workspace(workspace).project(project_slug)
    if version_num is None:
        versions = project.versions()
        if not versions:
            raise ValueError(f"No dataset versions found for {workspace}/{project_slug}.")
        version_obj = versions[0]
    else:
        version_obj = project.version(version_num)

    with tempfile.TemporaryDirectory() as tmp_dir:
        ds = version_obj.download(export_format, location=tmp_dir)
        return convert_roboflow_export(
            Path(ds.location),
            dest_dir=dest_dir,
            clean_dest=clean_dest,
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Download/convert Roboflow cardamom-grader dataset into ELVORA's 4-class folders."
    )
    parser.add_argument("--zip", type=str, default=None, help="Path to manually downloaded Roboflow .zip export")
    parser.add_argument("--source-dir", type=str, default=None, help="Path to extracted Roboflow dataset directory")
    parser.add_argument("--api-key", type=str, default=None, help="Roboflow API key (or set ROBOFLOW_API_KEY)")
    parser.add_argument("--version", type=int, default=None, help="Roboflow dataset version number")
    parser.add_argument("--format", type=str, default="yolov8", help="Roboflow export format (default: yolov8)")
    parser.add_argument("--clean", action="store_true", help="Clear existing class folders before importing")
    args = parser.parse_args()

    try:
        if args.zip:
            out = convert_roboflow_export(Path(args.zip), clean_dest=args.clean)
        elif args.source_dir:
            out = convert_roboflow_export(Path(args.source_dir), clean_dest=args.clean)
        else:
            from dotenv import load_dotenv

            load_dotenv(ML_DIR.parent / ".env")
            key = args.api_key or os.getenv("ROBOFLOW_API_KEY")
            if not key:
                print(
                    "ERROR: No --zip / --source-dir supplied and ROBOFLOW_API_KEY is not set.\n"
                    "Download the dataset from https://universe.roboflow.com/kunjuzs-workspace/cardamom-grader "
                    "in YOLOv8 or COCO format and run:\n"
                    "  venv\\Scripts\\python.exe backend\\ml\\import_roboflow_dataset.py --zip path\\to\\export.zip",
                    file=sys.stderr,
                )
                sys.exit(1)
            out = download_and_import_from_roboflow(
                api_key=key,
                version_num=args.version,
                export_format=args.format,
                clean_dest=args.clean,
            )

        print("Import completed:")
        print(json.dumps({k: v for k, v in out.items() if k != "inspection"}, indent=2))
        print("Dataset readiness:", out["inspection"]["class_counts"], "| Ready:", out["inspection"]["ready"])
    except Exception as exc:
        print(f"Import failed: {exc}", file=sys.stderr)
        sys.exit(1)
