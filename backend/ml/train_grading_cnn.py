"""Training script for ELVORA Cardamom Image Grading (PyTorch MobileNetV2 Transfer Learning)."""

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

ML_DIR = Path(__file__).resolve().parent
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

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


def train_grading_model(
    dataset_dir: Path | None = None,
    models_dir: Path | None = None,
    epochs: int = 8,
    batch_size: int = 16,
    learning_rate: float = 1e-3,
    min_per_class: int = DEFAULT_MIN_IMAGES_PER_CLASS,
    use_pretrained: bool = True,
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
    model, pretrained_used = build_mobilenet_v2(
        num_classes=len(GRADE_CLASSES), use_pretrained=use_pretrained
    )
    model = model.to(device)

    criterion = nn.CrossEntropyLoss()
    optimizer = torch.optim.Adam(model.parameters(), lr=learning_rate)

    best_val_acc = -1.0
    best_state = None
    best_val_loss = 0.0
    best_val_preds = []
    best_val_targets = []

    for _epoch in range(epochs):
        model.train()
        for inputs, targets in train_loader:
            inputs, targets = inputs.to(device), targets.to(device)
            optimizer.zero_grad()
            outputs = model(inputs)
            loss = criterion(outputs, targets)
            loss.backward()
            optimizer.step()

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
        if val_acc >= best_val_acc:
            best_val_acc = val_acc
            best_val_loss = epoch_val_loss
            best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}
            best_val_preds = epoch_preds
            best_val_targets = epoch_targets

    out_dir.mkdir(parents=True, exist_ok=True)
    model_path = out_dir / "cardamom_grade_cnn.pt"
    metadata_path = out_dir / "cardamom_grade_metadata.json"

    class_labels = [GRADE_DISPLAY_MAP[c] for c in GRADE_CLASSES]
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

    metadata = {
        "model_name": "ELVORA 4-Class Cardamom CNN Classifier (MobileNetV2 Transfer Learning)",
        "architecture": "mobilenet_v2",
        "pretrained_backbone": pretrained_used,
        "classes": class_labels,
        "input_size": 224,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset_dir": str(ds_dir),
        "class_counts": inspection["class_counts"],
        "total_images": inspection["total_images"],
        "train_size": len(train_paths),
        "val_size": len(val_paths),
        "epochs": epochs,
        "val_accuracy": round(best_val_acc, 4),
        "val_loss": round(best_val_loss, 4),
        "per_class_metrics": per_class_metrics,
        "confusion_matrix": cm,
    }
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    return {
        "model_path": str(model_path),
        "metadata_path": str(metadata_path),
        "metadata": metadata,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train ELVORA Cardamom Grading CNN")
    parser.add_argument("--dataset-dir", type=str, default=None)
    parser.add_argument("--models-dir", type=str, default=None)
    parser.add_argument("--epochs", type=int, default=8)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--min-per-class", type=int, default=DEFAULT_MIN_IMAGES_PER_CLASS)
    parser.add_argument("--no-pretrained", action="store_true")
    args = parser.parse_args()

    try:
        result = train_grading_model(
            dataset_dir=Path(args.dataset_dir) if args.dataset_dir else None,
            models_dir=Path(args.models_dir) if args.models_dir else None,
            epochs=args.epochs,
            batch_size=args.batch_size,
            min_per_class=args.min_per_class,
            use_pretrained=not args.no_pretrained,
        )
        print("Training completed successfully:")
        print(json.dumps(result["metadata"], indent=2))
    except ValueError as exc:
        print(f"Training aborted: {exc}", file=sys.stderr)
        sys.exit(1)
