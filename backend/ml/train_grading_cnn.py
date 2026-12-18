"""Training script for ELVORA Cardamom Image Grading (PyTorch MobileNetV2 Transfer Learning)."""

import argparse
import hashlib
import json
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

ML_DIR = Path(__file__).resolve().parent
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from ood import fit_and_save_ood_reference  # noqa: E402
from prepare_datasets import (  # noqa: E402
    DEFAULT_MIN_IMAGES_PER_CLASS,
    GRADE_CLASSES,
    GRADE_DISPLAY_MAP,
    IMAGE_DATASET_DIR,
    MODELS_DIR,
    inspect_image_dataset,
)


def build_mobilenet_v2(num_classes: int = 4, use_pretrained: bool = True):
    import torch.nn as nn
    from torchvision import models

    weights = None
    pretrained_used = False
    if use_pretrained:
        try:
            weights = models.MobileNet_V2_Weights.DEFAULT
            model = models.mobilenet_v2(weights=weights)
            pretrained_used = True
        except Exception:
            model = models.mobilenet_v2(weights=None)
    else:
        model = models.mobilenet_v2(weights=None)

    in_features = model.classifier[1].in_features
    model.classifier = nn.Sequential(
        nn.Dropout(p=0.2),
        nn.Linear(in_features, num_classes),
    )
    return model, pretrained_used


def _verify_split_integrity(
    train_paths: list[str],
    val_paths: list[str],
    train_labels: list[int],
    val_labels: list[int],
    class_labels: list[str],
    fail_on_duplicate_leakage: bool = False,
) -> dict:
    """Verify stratified class counts and check for SHA-256 duplicate leakage between splits."""
    train_hashes = {hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in train_paths}
    val_hashes = {hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in val_paths}
    overlap = train_hashes & val_hashes
    if fail_on_duplicate_leakage and overlap:
        raise ValueError(
            f"Detected {len(overlap)} duplicate image hash(es) leaking between train and validation splits."
        )

    train_counts = Counter(train_labels)
    val_counts = Counter(val_labels)
    return {
        "stratified": True,
        "random_state": 42,
        "val_ratio": 0.2,
        "duplicate_leakage_count": len(overlap),
        "train_class_counts": {
            cls_name: int(train_counts.get(idx, 0))
            for idx, cls_name in enumerate(class_labels)
        },
        "val_class_counts": {
            cls_name: int(val_counts.get(idx, 0))
            for idx, cls_name in enumerate(class_labels)
        },
    }


def train_grading_model(
    dataset_dir: Path | None = None,
    models_dir: Path | None = None,
    epochs: int = 8,
    batch_size: int = 16,
    learning_rate: float = 1e-3,
    min_per_class: int = DEFAULT_MIN_IMAGES_PER_CLASS,
    use_pretrained: bool = True,
    fail_on_duplicate_leakage: bool = False,
):
    import torch
    import torch.nn as nn
    from sklearn.metrics import classification_report, confusion_matrix
    from sklearn.model_selection import train_test_split
    from torch.utils.data import DataLoader, Dataset
    from torchvision import transforms

    ds_dir = Path(dataset_dir) if dataset_dir else IMAGE_DATASET_DIR
    out_dir = Path(models_dir) if models_dir else MODELS_DIR

    inspection = inspect_image_dataset(ds_dir, min_per_class=min_per_class)
    if not inspection["ready"]:
        raise ValueError(
            "Insufficient or missing cardamom image dataset. "
            f"Directory: {inspection['dataset_dir']}. "
            f"Counts: {inspection['class_counts']}. "
            f"Need at least {min_per_class} readable images in each of "
            "Premium, Standard, Substandard, and Defects."
        )

    samples = inspection["samples"]
    paths = [s[0] for s in samples]
    labels = [s[1] for s in samples]

    train_paths, val_paths, train_labels, val_labels = train_test_split(
        paths,
        labels,
        test_size=0.2,
        random_state=42,
        stratify=labels,
    )
    class_labels = [GRADE_DISPLAY_MAP[c] for c in GRADE_CLASSES]
    split_verification = _verify_split_integrity(
        train_paths,
        val_paths,
        train_labels,
        val_labels,
        class_labels,
        fail_on_duplicate_leakage=fail_on_duplicate_leakage,
    )

    class CardamomImageDataset(Dataset):
        def __init__(self, img_paths, img_labels, transform):
            self.img_paths = img_paths
            self.img_labels = img_labels
            self.transform = transform

        def __len__(self):
            return len(self.img_paths)

        def __getitem__(self, idx):
            with Image.open(self.img_paths[idx]) as img:
                rgb = img.convert("RGB")
                tensor = self.transform(rgb)
            return tensor, self.img_labels[idx]

    train_transform = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.RandomHorizontalFlip(),
        transforms.RandomRotation(15),
        transforms.ColorJitter(brightness=0.15, contrast=0.15, saturation=0.15),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    val_transform = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    train_ds = CardamomImageDataset(train_paths, train_labels, train_transform)
    val_ds = CardamomImageDataset(val_paths, val_labels, val_transform)

    train_loader = DataLoader(train_ds, batch_size=batch_size, shuffle=True)
    val_loader = DataLoader(val_ds, batch_size=batch_size, shuffle=False)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    cuda_available = torch.cuda.is_available()
    cuda_device_name = torch.cuda.get_device_name(0) if cuda_available else None

    model, pretrained_used = build_mobilenet_v2(
        num_classes=len(GRADE_CLASSES), use_pretrained=use_pretrained
    )
    model = model.to(device)

    criterion = nn.CrossEntropyLoss()
    optimizer = torch.optim.Adam(model.parameters(), lr=learning_rate)

    best_val_acc = -1.0
    best_state = None
    best_val_loss = 0.0
    best_train_acc = 0.0
    best_train_loss = 0.0
    best_epoch = 0
    best_val_preds = []
    best_val_targets = []
    epoch_history = []

    train_start = time.perf_counter()
    for epoch_idx in range(1, epochs + 1):
        model.train()
        train_correct = 0
        train_total = 0
        train_loss_sum = 0.0
        for inputs, targets in train_loader:
            inputs, targets = inputs.to(device), targets.to(device)
            optimizer.zero_grad()
            outputs = model(inputs)
            loss = criterion(outputs, targets)
            loss.backward()
            optimizer.step()

            train_loss_sum += float(loss.item()) * inputs.size(0)
            train_preds = outputs.argmax(dim=1)
            train_correct += int((train_preds == targets).sum().item())
            train_total += int(targets.size(0))

        epoch_train_acc = train_correct / max(1, train_total)
        epoch_train_loss = train_loss_sum / max(1, train_total)

        model.eval()
        correct = 0
        total = 0
        val_loss_sum = 0.0
        epoch_preds = []
        epoch_targets = []
        with torch.no_grad():
            for inputs, targets in val_loader:
                inputs, targets = inputs.to(device), targets.to(device)
                outputs = model(inputs)
                loss = criterion(outputs, targets)
                val_loss_sum += float(loss.item()) * inputs.size(0)
                preds = outputs.argmax(dim=1)
                correct += int((preds == targets).sum().item())
                total += int(targets.size(0))
                epoch_preds.extend(preds.cpu().tolist())
                epoch_targets.extend(targets.cpu().tolist())

        val_acc = correct / max(1, total)
        epoch_val_loss = val_loss_sum / max(1, total)
        epoch_history.append({
            "epoch": epoch_idx,
            "train_loss": round(epoch_train_loss, 4),
            "train_accuracy": round(epoch_train_acc, 4),
            "val_loss": round(epoch_val_loss, 4),
            "val_accuracy": round(val_acc, 4),
        })
        print(
            f"Epoch {epoch_idx}/{epochs} [{device}] | "
            f"train_loss={epoch_train_loss:.4f} train_acc={epoch_train_acc:.4f} | "
            f"val_loss={epoch_val_loss:.4f} val_acc={val_acc:.4f}",
            flush=True,
        )
        if val_acc >= best_val_acc:
            best_val_acc = val_acc
            best_val_loss = epoch_val_loss
            best_train_acc = epoch_train_acc
            best_train_loss = epoch_train_loss
            best_epoch = epoch_idx
            best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}
            best_val_preds = epoch_preds
            best_val_targets = epoch_targets

    training_time_seconds = round(time.perf_counter() - train_start, 2)

    out_dir.mkdir(parents=True, exist_ok=True)
    model_path = out_dir / "cardamom_grade_cnn.pt"
    metadata_path = out_dir / "cardamom_grade_metadata.json"

    label_indices = list(range(len(class_labels)))

    cm = confusion_matrix(
        best_val_targets, best_val_preds, labels=label_indices
    ).tolist()
    report = classification_report(
        best_val_targets,
        best_val_preds,
        labels=label_indices,
        target_names=class_labels,
        output_dict=True,
        zero_division=0,
    )
    per_class_metrics = {
        cls_name: {
            "precision": round(float(report[cls_name]["precision"]), 4),
            "recall": round(float(report[cls_name]["recall"]), 4),
            "f1_score": round(float(report[cls_name]["f1-score"]), 4),
            "support": int(report[cls_name]["support"]),
        }
        for cls_name in class_labels
    }

    torch.save(
        {
            "architecture": "mobilenet_v2",
            "classes": class_labels,
            "input_size": 224,
            "pretrained_backbone": pretrained_used,
            "state_dict": best_state or model.state_dict(),
        },
        model_path,
    )

    if best_state:
        model.load_state_dict(best_state)
    ood_summary = fit_and_save_ood_reference(
        model=model.cpu(),
        train_paths=train_paths,
        train_labels=train_labels,
        classes=class_labels,
        input_size=224,
        out_path=out_dir / "cardamom_grade_ood.npz",
        val_paths=val_paths,
        val_labels=val_labels,
    )

    metadata = {
        "model_name": "ELVORA 4-Class Cardamom CNN Classifier (MobileNetV2 Transfer Learning)",
        "architecture": "mobilenet_v2",
        "pretrained_backbone": pretrained_used,
        "device": str(device),
        "cuda_available": cuda_available,
        "cuda_device_name": cuda_device_name,
        "torch_version": torch.__version__,
        "classes": class_labels,
        "input_size": 224,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "training_time_seconds": training_time_seconds,
        "dataset_dir": str(ds_dir),
        "class_counts": inspection["class_counts"],
        "total_images": inspection["total_images"],
        "train_size": len(train_paths),
        "val_size": len(val_paths),
        "split_verification": split_verification,
        "epochs": epochs,
        "best_epoch": best_epoch,
        "train_accuracy": round(best_train_acc, 4),
        "train_loss": round(best_train_loss, 4),
        "val_accuracy": round(best_val_acc, 4),
        "val_loss": round(best_val_loss, 4),
        "epoch_history": epoch_history,
        "per_class_metrics": per_class_metrics,
        "confusion_matrix": cm,
        "ood_reference": ood_summary,
    }
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    return {
        "model_path": str(model_path),
        "metadata_path": str(metadata_path),
        "metadata": metadata,
    }


def build_ood_for_existing_model(
    dataset_dir: Path | None = None,
    models_dir: Path | None = None,
) -> dict:
    """Generate OOD reference stats from the existing frozen MobileNetV2 checkpoint without retraining."""
    import torch
    from sklearn.model_selection import train_test_split

    ds_dir = Path(dataset_dir) if dataset_dir else IMAGE_DATASET_DIR
    out_dir = Path(models_dir) if models_dir else MODELS_DIR
    model_path = out_dir / "cardamom_grade_cnn.pt"
    if not model_path.is_file():
        raise FileNotFoundError(f"Trained model not found at {model_path}")

    inspection = inspect_image_dataset(ds_dir, min_per_class=DEFAULT_MIN_IMAGES_PER_CLASS)
    if not inspection["ready"]:
        raise ValueError(f"Dataset not ready at {ds_dir}: {inspection['class_counts']}")

    samples = inspection["samples"]
    paths = [s[0] for s in samples]
    labels = [s[1] for s in samples]
    train_paths, val_paths, train_labels, val_labels = train_test_split(
        paths,
        labels,
        test_size=0.2,
        random_state=42,
        stratify=labels,
    )

    checkpoint = torch.load(model_path, map_location="cpu", weights_only=True)
    classes = checkpoint.get("classes") or [GRADE_DISPLAY_MAP[c] for c in GRADE_CLASSES]
    input_size = int(checkpoint.get("input_size", 224))
    model, _ = build_mobilenet_v2(num_classes=len(classes), use_pretrained=False)
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()

    return fit_and_save_ood_reference(
        model=model,
        train_paths=train_paths,
        train_labels=train_labels,
        classes=classes,
        input_size=input_size,
        out_path=out_dir / "cardamom_grade_ood.npz",
        val_paths=val_paths,
        val_labels=val_labels,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train ELVORA Cardamom Grading CNN")
    parser.add_argument("--dataset-dir", type=str, default=None)
    parser.add_argument("--models-dir", type=str, default=None)
    parser.add_argument("--epochs", type=int, default=8)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--min-per-class", type=int, default=DEFAULT_MIN_IMAGES_PER_CLASS)
    parser.add_argument("--no-pretrained", action="store_true")
    parser.add_argument("--strict-split", action="store_true", help="Abort if any duplicate image hashes overlap between train and val splits")
    parser.add_argument("--build-ood-only", action="store_true", help="Generate OOD reference stats from the existing checkpoint without retraining")
    args = parser.parse_args()

    try:
        if args.build_ood_only:
            ood_out = build_ood_for_existing_model(
                dataset_dir=Path(args.dataset_dir) if args.dataset_dir else None,
                models_dir=Path(args.models_dir) if args.models_dir else None,
            )
            print("OOD reference statistics generated without modifying model weights:")
            print(json.dumps(ood_out, indent=2))
        else:
            result = train_grading_model(
                dataset_dir=Path(args.dataset_dir) if args.dataset_dir else None,
                models_dir=Path(args.models_dir) if args.models_dir else None,
                epochs=args.epochs,
                batch_size=args.batch_size,
                min_per_class=args.min_per_class,
                use_pretrained=not args.no_pretrained,
                fail_on_duplicate_leakage=args.strict_split,
            )
            print("Training completed successfully:")
            print(json.dumps(result["metadata"], indent=2))
    except (ValueError, FileNotFoundError) as exc:
        print(f"Training aborted: {exc}", file=sys.stderr)
        sys.exit(1)
