"""Auto-check pre-trained cardamom grading availability and download/analyze a locally trainable dataset."""

import argparse
import hashlib
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from PIL import Image, UnidentifiedImageError

ML_DIR = Path(__file__).resolve().parent
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from import_roboflow_dataset import (  # noqa: E402
    convert_roboflow_export,
    download_and_import_from_roboflow,
    map_roboflow_class,
)
from prepare_datasets import (  # noqa: E402
    DEFAULT_MIN_IMAGES_PER_CLASS,
    GRADE_CLASSES,
    IMAGE_DATASET_DIR,
    MODELS_DIR,
    VALID_IMAGE_EXTS,
    inspect_image_dataset,
)

HF_DATASET_ID = "nizzad/CardamomQV-880"
HF_TREE_URL = f"https://huggingface.co/api/datasets/{HF_DATASET_ID}/tree/main"
HF_RESOLVE_BASE = f"https://huggingface.co/datasets/{HF_DATASET_ID}/resolve/main"
USER_AGENT = "ELVORA-ML-DatasetTool/1.0"


def check_local_model_status(models_dir: Path | None = None) -> dict:
    """Check whether a compatible 4-class MobileNetV2 model already exists locally."""
    m_dir = Path(models_dir) if models_dir else MODELS_DIR
    model_path = m_dir / "cardamom_grade_cnn.pt"
    meta_path = m_dir / "cardamom_grade_metadata.json"
    available = model_path.is_file() and model_path.stat().st_size > 0
    return {
        "local_model_available": available,
        "model_path": str(model_path),
        "metadata_exists": meta_path.is_file(),
    }


def parse_hf_cardamom_filename(filename: str) -> tuple[str, str] | None:
    """Map a CardamomQV-880 filename (e.g. 'premium (12).jpg') to (target_class, clean_filename)."""
    path = Path(filename)
    ext = path.suffix.lower()
    if ext not in VALID_IMAGE_EXTS:
        return None

    stem = path.stem.strip()
    match = re.match(r"^([a-zA-Z_-]+)\s*\((\d+)\)$", stem)
    if match:
        raw_cls, index_str = match.group(1), match.group(2)
        mapped = map_roboflow_class(raw_cls)
        if not mapped:
            return None
        clean_name = f"cardamomqv_{mapped.lower()}_{int(index_str):03d}{ext}"
        return mapped, clean_name

    prefix = re.split(r"[\s(_-]+", stem, maxsplit=1)[0]
    mapped = map_roboflow_class(prefix)
    if not mapped:
        return None
    safe_stem = re.sub(r"[^a-zA-Z0-9_-]+", "_", stem).strip("_").lower()
    return mapped, f"cardamomqv_{safe_stem}{ext}"


def _fetch_hf_tree(tree_url: str = HF_TREE_URL, timeout: int = 30) -> list[dict]:
    req = urllib.request.Request(tree_url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _verify_image_file(path: Path) -> bool:
    try:
        with Image.open(path) as img:
            rgb = img.convert("RGB")
            rgb.load()
        return True
    except (UnidentifiedImageError, OSError, ValueError):
        return False


def _download_single_hf_image(
    remote_path: str,
    dest_path: Path,
    resolve_base: str = HF_RESOLVE_BASE,
    retries: int = 3,
    timeout: int = 60,
) -> str:
    if dest_path.exists() and _verify_image_file(dest_path):
        return "skipped_existing"

    dest_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = dest_path.with_suffix(dest_path.suffix + ".part")
    url = f"{resolve_base}/{urllib.parse.quote(remote_path)}"

    last_err = None
    for _ in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp, tmp_path.open("wb") as out:
                while True:
                    chunk = resp.read(65536)
                    if not chunk:
                        break
                    out.write(chunk)
            if not _verify_image_file(tmp_path):
                raise ValueError(f"Downloaded file failed image verification: {remote_path}")
            tmp_path.replace(dest_path)
            return "downloaded"
        except Exception as exc:
            last_err = exc
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)
    raise RuntimeError(f"Failed downloading {remote_path}: {last_err}")


def download_huggingface_cardamomqv(
    dest_dir: Path | None = None,
    clean_dest: bool = False,
    max_workers: int = 8,
) -> dict:
    """Download nizzad/CardamomQV-880 into ELVORA's 4-class locally trainable folder layout."""
    dest = Path(dest_dir) if dest_dir else IMAGE_DATASET_DIR
    if clean_dest and dest.exists():
        for cls_name in GRADE_CLASSES:
            cls_dir = dest / cls_name
            if cls_dir.exists():
                for item in cls_dir.iterdir():
                    if item.is_file():
                        item.unlink()

    for cls_name in GRADE_CLASSES:
        (dest / cls_name).mkdir(parents=True, exist_ok=True)

    tree = _fetch_hf_tree()
    targets = []
    ignored_files = []
    for entry in tree:
        if entry.get("type") != "file":
            continue
        remote_path = entry["path"]
        parsed = parse_hf_cardamom_filename(remote_path)
        if not parsed:
            ignored_files.append(remote_path)
            continue
        target_cls, clean_name = parsed
        targets.append((remote_path, target_cls, dest / target_cls / clean_name))

    if not targets:
        raise RuntimeError(f"No valid cardamom class images found in {HF_DATASET_ID}.")

    downloaded = 0
    reused = 0
    failed = []
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        future_map = {
            pool.submit(_download_single_hf_image, remote_path, out_path): (remote_path, target_cls)
            for remote_path, target_cls, out_path in targets
        }
        for future in as_completed(future_map):
            remote_path, _ = future_map[future]
            try:
                status = future.result()
                if status == "downloaded":
                    downloaded += 1
                else:
                    reused += 1
            except Exception as exc:
                failed.append({"file": remote_path, "error": str(exc)})

    if failed:
        raise RuntimeError(f"Some downloads failed ({len(failed)}): {failed[:3]}")

    return {
        "source": f"huggingface:{HF_DATASET_ID}",
        "dataset_url": f"https://huggingface.co/datasets/{HF_DATASET_ID}",
        "downloaded_count": downloaded,
        "reused_existing_count": reused,
        "ignored_non_dataset_files": ignored_files,
        "dest_dir": str(dest),
    }


def analyze_image_dataset(
    dataset_dir: Path | None = None,
    min_per_class: int = DEFAULT_MIN_IMAGES_PER_CLASS,
) -> dict:
    """Analyze class distribution, image dimensions, modes, file sizes, and exact duplicate hashes."""
    root = Path(dataset_dir) if dataset_dir else IMAGE_DATASET_DIR
    inspection = inspect_image_dataset(root, min_per_class=min_per_class)

    resolutions = Counter()
    modes = Counter()
    extensions = Counter()
    size_bytes_by_class = defaultdict(int)
    hash_locations = defaultdict(list)

    for cls_name in GRADE_CLASSES:
        cls_dir = root / cls_name
        if not cls_dir.is_dir():
            continue
        for path in sorted(cls_dir.iterdir()):
            if not path.is_file() or path.suffix.lower() not in VALID_IMAGE_EXTS:
                continue
            try:
                with Image.open(path) as img:
                    resolutions[f"{img.width}x{img.height}"] += 1
                    modes[img.mode] += 1
                extensions[path.suffix.lower()] += 1
                size_bytes_by_class[cls_name] += path.stat().st_size
                digest = hashlib.sha256(path.read_bytes()).hexdigest()
                hash_locations[digest].append((cls_name, path.name))
            except (UnidentifiedImageError, OSError, ValueError):
                continue

    within_class_dups = []
    cross_class_dups = []
    for digest, locs in hash_locations.items():
        if len(locs) < 2:
            continue
        distinct_classes = {c for c, _ in locs}
        entry = {"sha256": digest[:12], "files": [f"{c}/{n}" for c, n in locs]}
        if len(distinct_classes) > 1:
            cross_class_dups.append(entry)
        else:
            within_class_dups.append(entry)

    total_bytes = sum(size_bytes_by_class.values())
    return {
        "dataset_dir": inspection["dataset_dir"],
        "ready_for_training": inspection["ready"],
        "total_images": inspection["total_images"],
        "invalid_files_count": inspection["invalid_files_count"],
        "class_counts": inspection["class_counts"],
        "missing_or_insufficient_classes": inspection["missing_or_insufficient_classes"],
        "total_size_mb": round(total_bytes / (1024 * 1024), 2),
        "size_mb_by_class": {
            cls_name: round(size_bytes_by_class[cls_name] / (1024 * 1024), 2)
            for cls_name in GRADE_CLASSES
        },
        "resolutions": dict(resolutions),
        "color_modes": dict(modes),
        "extensions": dict(extensions),
        "duplicate_groups_within_class": len(within_class_dups),
        "duplicate_groups_cross_class": len(cross_class_dups),
        "cross_class_duplicates": cross_class_dups,
        "within_class_duplicates": within_class_dups[:10],
    }


def remove_exact_duplicates(
    dataset_dir: Path | None = None,
    dry_run: bool = False,
) -> dict:
    """Safely remove exact SHA-256 duplicates: all copies for cross-class conflicts, extras for within-class."""
    root = Path(dataset_dir) if dataset_dir else IMAGE_DATASET_DIR
    hash_locations = defaultdict(list)

    for cls_name in GRADE_CLASSES:
        cls_dir = root / cls_name
        if not cls_dir.is_dir():
            continue
        for path in sorted(cls_dir.iterdir()):
            if not path.is_file() or path.suffix.lower() not in VALID_IMAGE_EXTS:
                continue
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            hash_locations[digest].append((cls_name, path))

    removed_cross_class = []
    removed_within_class = []
    kept_within_class = []

    for digest, locs in sorted(hash_locations.items()):
        if len(locs) < 2:
            continue
        distinct_classes = {cls_name for cls_name, _ in locs}
        if len(distinct_classes) > 1:
            # Remove all copies of cross-class duplicates to prevent contradictory labels and split leakage.
            for cls_name, path in locs:
                if not dry_run:
                    path.unlink()
                removed_cross_class.append(f"{cls_name}/{path.name}")
        else:
            keep_cls, keep_path = locs[0]
            kept_within_class.append(f"{keep_cls}/{keep_path.name}")
            for cls_name, path in locs[1:]:
                if not dry_run:
                    path.unlink()
                removed_within_class.append(f"{cls_name}/{path.name}")

    return {
        "dry_run": dry_run,
        "removed_cross_class_count": len(removed_cross_class),
        "removed_within_class_count": len(removed_within_class),
        "removed_cross_class": removed_cross_class,
        "removed_within_class": removed_within_class,
        "kept_within_class": kept_within_class,
    }


def auto_check_and_prepare(
    source: str = "auto",
    zip_path: Path | None = None,
    source_dir: Path | None = None,
    api_key: str | None = None,
    version_num: int | None = None,
    dest_dir: Path | None = None,
    clean_dest: bool = False,
) -> dict:
    """Auto-check local model availability, else fetch dataset from Roboflow or Hugging Face."""
    model_status = check_local_model_status()
    dest = Path(dest_dir) if dest_dir else IMAGE_DATASET_DIR

    if zip_path:
        import_info = convert_roboflow_export(zip_path, dest_dir=dest, clean_dest=clean_dest)
        acquisition = {"source": "roboflow_zip", "details": {k: v for k, v in import_info.items() if k != "inspection"}}
    elif source_dir:
        import_info = convert_roboflow_export(source_dir, dest_dir=dest, clean_dest=clean_dest)
        acquisition = {"source": "roboflow_dir", "details": {k: v for k, v in import_info.items() if k != "inspection"}}
    elif source == "roboflow":
        if not api_key:
            raise ValueError("Roboflow download requested without ROBOFLOW_API_KEY or --zip.")
        import_info = download_and_import_from_roboflow(
            api_key=api_key,
            version_num=version_num,
            dest_dir=dest,
            clean_dest=clean_dest,
        )
        acquisition = {"source": "roboflow_api", "details": {k: v for k, v in import_info.items() if k != "inspection"}}
    elif source == "huggingface":
        acquisition = download_huggingface_cardamomqv(dest_dir=dest, clean_dest=clean_dest)
    else:
        # Auto mode: use Roboflow if an API key is configured, otherwise fall back to public CardamomQV-880.
        if api_key:
            try:
                import_info = download_and_import_from_roboflow(
                    api_key=api_key,
                    version_num=version_num,
                    dest_dir=dest,
                    clean_dest=clean_dest,
                )
                acquisition = {
                    "source": "roboflow_api",
                    "details": {k: v for k, v in import_info.items() if k != "inspection"},
                }
            except Exception as rf_exc:
                hf_info = download_huggingface_cardamomqv(dest_dir=dest, clean_dest=clean_dest)
                acquisition = {
                    **hf_info,
                    "roboflow_fallback_reason": str(rf_exc),
                }
        else:
            hf_info = download_huggingface_cardamomqv(dest_dir=dest, clean_dest=clean_dest)
            acquisition = {
                **hf_info,
                "roboflow_fallback_reason": (
                    "ROBOFLOW_API_KEY not configured and no --zip export provided; "
                    "downloaded public Hugging Face CardamomQV-880 dataset instead."
                ),
            }

    analysis = analyze_image_dataset(dest)
    return {
        "local_model_status": model_status,
        "acquisition": acquisition,
        "analysis": analysis,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Auto-check cardamom grading model/dataset and download into ELVORA's 4-class folder format."
    )
    parser.add_argument(
        "--source",
        choices=["auto", "roboflow", "huggingface"],
        default="auto",
        help="Dataset source strategy (default: auto).",
    )
    parser.add_argument("--zip", type=str, default=None, help="Path to manually downloaded Roboflow .zip export")
    parser.add_argument("--source-dir", type=str, default=None, help="Path to extracted Roboflow dataset directory")
    parser.add_argument("--api-key", type=str, default=None, help="Roboflow API key (or set ROBOFLOW_API_KEY)")
    parser.add_argument("--version", type=int, default=None, help="Roboflow dataset version number")
    parser.add_argument("--dest-dir", type=str, default=None, help="Destination image folder (default: cardamom_images)")
    parser.add_argument("--clean", action="store_true", help="Clear existing class folders before importing")
    parser.add_argument("--analyze-only", action="store_true", help="Only analyze existing local dataset without downloading")
    parser.add_argument("--dedup", action="store_true", help="Safely remove exact duplicate images before analysis")
    args = parser.parse_args()

    try:
        dest_arg = Path(args.dest_dir) if args.dest_dir else None
        if args.dedup and args.analyze_only:
            dedup_out = remove_exact_duplicates(dest_arg)
            out = {
                "local_model_status": check_local_model_status(),
                "deduplication": dedup_out,
                "analysis": analyze_image_dataset(dest_arg),
            }
        elif args.analyze_only:
            out = {
                "local_model_status": check_local_model_status(),
                "analysis": analyze_image_dataset(dest_arg),
            }
        else:
            from dotenv import load_dotenv

            load_dotenv(ML_DIR.parent / ".env")
            key = args.api_key or os.getenv("ROBOFLOW_API_KEY")
            out = auto_check_and_prepare(
                source=args.source,
                zip_path=Path(args.zip) if args.zip else None,
                source_dir=Path(args.source_dir) if args.source_dir else None,
                api_key=key,
                version_num=args.version,
                dest_dir=dest_arg,
                clean_dest=args.clean,
            )
            if args.dedup:
                out["deduplication"] = remove_exact_duplicates(dest_arg)
                out["analysis"] = analyze_image_dataset(dest_arg)
        print(json.dumps(out, indent=2))
    except Exception as exc:
        print(f"Dataset setup failed: {exc}", file=sys.stderr)
        sys.exit(1)
