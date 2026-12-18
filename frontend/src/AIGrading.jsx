import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ScanLine,
  Upload,
  Loader2,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  AlertTriangle,
  FolderOpen,
  Cpu,
} from "lucide-react";
import Navbar from "./Navbar";
import {
  apiFetch,
  clearAuthTokens,
  extractErrorMessage,
  parseJsonSafe,
} from "./api";

export default function AIGrading() {
  const [user, setUser] = useState(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [modelStatus, setModelStatus] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    const token = localStorage.getItem("access_token");
    if (!token) {
      navigate("/login");
      return;
    }

    let active = true;
    Promise.all([
      apiFetch("/api/accounts/profile/"),
      apiFetch("/api/lots/ai/grade/"),
    ])
      .then(async ([profileRes, statusRes]) => {
        if (!active) return;
        if (profileRes.status === 401 || statusRes.status === 401) {
          clearAuthTokens();
          navigate("/login");
          return;
        }
        if (profileRes.ok) {
          setUser(await profileRes.json());
        }
        const statusData = await parseJsonSafe(statusRes);
        if (!statusRes.ok) {
          throw new Error(
            extractErrorMessage(statusData, "Unable to check AI grading model status.")
          );
        }
        setModelStatus(statusData);
      })
      .catch((err) => {
        if (active) setError(err.message || "Failed to load AI grading status.");
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });

    return () => {
      active = false;
    };
  }, [navigate]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setResult(null);
    setError("");
  };

  const handleAnalyze = async (e) => {
    e.preventDefault();
    if (!imageFile) {
      setError("Please select a cardamom image first.");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);

    const formData = new FormData();
    formData.append("image", imageFile);

    try {
      const res = await apiFetch("/api/lots/ai/grade/", {
        method: "POST",
        body: formData,
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        if (data && typeof data.model_trained === "boolean") {
          setModelStatus(data);
        }
        throw new Error(extractErrorMessage(data, "Image classification failed."));
      }
      setResult(data);
    } catch (err) {
      setError(err.message || "Unable to classify image.");
    } finally {
      setLoading(false);
    }
  };

  if (statusLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f5f2e8] text-[#315d3d]">
        <Loader2 className="h-9 w-9 animate-spin" />
        <p className="font-semibold">Checking AI Cardamom Grading Model...</p>
      </div>
    );
  }

  const isTrained = Boolean(modelStatus?.model_trained);
  const supportedClasses =
    modelStatus?.supported_classes && modelStatus.supported_classes.length > 0
      ? modelStatus.supported_classes
      : ["Premium", "Standard", "Substandard", "Defects"];
  const classCounts = modelStatus?.dataset_status?.class_counts || {};
  const modelInfo = result?.model_info || modelStatus?.model_info;
  const supportedInputScope =
    result?.supported_input_scope ||
    modelStatus?.supported_input_scope ||
    "Supported input: single green cardamom pod photographed against a plain light background. Bulk piles, black cardamom, transparent cutouts, and complex scenes are unsupported.";
  const isSupportedResult = Boolean(
    result &&
      result.supported !== false &&
      !result.is_out_of_distribution &&
      result.predicted_grade
  );

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role={user?.role || "farmer"} />

      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <Link
          to={user?.role === "admin" ? "/admin-dashboard" : "/dashboard"}
          className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-[#315d3d] hover:underline"
        >
          <ArrowLeft size={17} /> Back to Dashboard
        </Link>

        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#203d2e] sm:text-3xl">
              AI Cardamom Grading (CNN Classifier)
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Classify cardamom pods into {supportedClasses.join(", ")} using a trained MobileNetV2 transfer-learning model.
            </p>
          </div>
          <span
            className={`rounded-full px-4 py-1.5 text-xs font-bold uppercase tracking-wider ${
              isTrained
                ? "bg-green-100 text-green-800"
                : "border border-[#dfbd70] bg-[#fff9eb] text-[#7b5b1e]"
            }`}
          >
            {isTrained ? "Trained CNN Model Loaded" : "Untrained — Dataset Required"}
          </span>
        </div>

        {/* Model Readiness Banner */}
        {isTrained ? (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
            <Cpu className="mt-0.5 shrink-0 text-[#315d3d]" size={20} />
            <div>
              <p className="font-bold">
                {modelInfo?.model_name || "Trained MobileNetV2 Classifier Ready"}
              </p>
                <p className="mt-1 text-xs leading-relaxed">
                  Validation Accuracy:{" "}
                  <span className="font-bold">
                    {modelInfo?.val_accuracy !== undefined
                      ? `${(modelInfo.val_accuracy * 100).toFixed(1)}%`
                      : "N/A"}
                  </span>{" "}
                  • Trained on {modelInfo?.total_images ?? "?"} images (Train:{" "}
                  {modelInfo?.train_size ?? "?"}, Val: {modelInfo?.val_size ?? "?"})
                  {modelStatus?.ood_detection_enabled ? " • OOD Guard Active" : ""}
                </p>
                <p className="mt-1.5 text-xs text-green-800/90">
                  {supportedInputScope}
                </p>
              </div>
            </div>
        ) : (
          <div className="mb-6 rounded-2xl border border-[#dfbd70] bg-[#fff9eb] p-5 text-sm text-[#6b4f18]">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 shrink-0 text-[#a47b32]" size={20} />
              <div className="w-full">
                <p className="font-bold">
                  No Trained CNN Model Found — Genuine Dataset Required
                </p>
                <p className="mt-1 text-xs leading-relaxed">
                  {modelStatus?.message} ELVORA does not generate fake predictions when no trained model exists.
                </p>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {supportedClasses.map((cls) => (
                    <div
                      key={cls}
                      className="rounded-xl border border-[#e5dfcf] bg-white p-3 text-xs"
                    >
                      <p className="font-bold text-[#203d2e]">{cls}</p>
                      <p className="mt-0.5 text-gray-600">
                        Images found:{" "}
                        <span className="font-bold text-[#315d3d]">
                          {classCounts[cls] ?? 0}
                        </span>{" "}
                        / {modelStatus?.dataset_status?.min_required_per_class ?? 10} min
                      </p>
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex items-center gap-2 rounded-xl bg-white/80 p-3 text-xs text-[#203d2e]">
                  <FolderOpen size={15} className="shrink-0 text-[#315d3d]" />
                  <span>
                    Place images in{" "}
                    <code className="font-semibold">
                      backend/ml/datasets/cardamom_images/
                    </code>{" "}
                    under{" "}
                    {supportedClasses.map((cls, idx) => (
                      <span key={cls}>
                        <code className="font-semibold">{cls}</code>
                        {idx < supportedClasses.length - 1 ? ", " : ""}
                      </span>
                    ))}
                    , then run{" "}
                    <code className="font-semibold">
                      {modelStatus?.training_command || "python backend/ml/train_grading_cnn.py"}
                    </code>
                    .
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Upload Panel */}
          <form
            onSubmit={handleAnalyze}
            className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm"
          >
            <div className="mb-4 flex items-center gap-2.5">
              <div className="rounded-xl bg-[#e9f0e7] p-2.5 text-[#315d3d]">
                <ScanLine size={22} />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#203d2e]">
                  Upload Cardamom Image
                </h2>
                <p className="text-xs text-gray-500">
                  Preprocessed to 224×224 RGB for MobileNetV2 inference
                </p>
              </div>
            </div>

            {error && (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#c7d7c5] bg-[#faf8f2] p-6 text-center transition hover:bg-[#e9f0e7]/50">
              <Upload className="mb-2 text-[#315d3d]" size={28} />
              <span className="text-sm font-semibold text-[#203d2e]">
                {imageFile ? imageFile.name : "Click to choose cardamom image"}
              </span>
              <span className="mt-1 text-xs text-gray-500">
                Supports JPG, JPEG, PNG, WEBP
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            {previewUrl && (
              <div className="mt-4 overflow-hidden rounded-2xl border border-[#e5dfcf]">
                <img
                  src={previewUrl}
                  alt="Uploaded cardamom preview"
                  className="h-56 w-full object-cover"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !imageFile}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-3 font-bold text-white transition hover:bg-[#244a30] disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  Running CNN Classification...
                </>
              ) : (
                <>
                  <Sparkles size={18} />
                  Classify Cardamom Grade
                </>
              )}
            </button>
          </form>

          {/* Results Panel */}
          <div className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold text-[#203d2e]">
              Classification Results
            </h2>

            {!result ? (
              <div className="flex h-72 flex-col items-center justify-center text-center text-gray-500">
                <ScanLine size={40} className="mb-3 text-[#315d3d]/40" />
                <p className="text-sm font-medium">
                  {isTrained
                    ? "Upload a single green cardamom pod image on a plain light background and click Classify Cardamom Grade."
                    : `Once a trained CNN model is available, upload an image here to get ${supportedClasses.join(
                        " / "
                      )} predictions and confidence.`}
                </p>
              </div>
            ) : !isSupportedResult ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 shrink-0 text-amber-700" size={22} />
                    <div className="w-full">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                          Out-of-Distribution / Unsupported Input
                        </span>
                        <span className="rounded-full bg-amber-200/80 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                          No Reliable Grade
                        </span>
                      </div>
                      <p className="mt-2 text-sm font-semibold leading-relaxed">
                        {result.warning ||
                          "This image is outside the model's supported single green cardamom pod distribution, so a reliable grade cannot be assigned."}
                      </p>

                      {Array.isArray(result.ood_reasons) && result.ood_reasons.length > 0 && (
                        <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-amber-900">
                          {result.ood_reasons.map((reason) => (
                            <li key={reason}>{reason}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>

                {result.ood_metrics?.ood_available && (
                  <div className="rounded-2xl border border-[#e5dfcf] bg-[#faf8f2] p-4 text-xs text-gray-700">
                    <p className="font-bold text-[#203d2e]">
                      OOD Diagnostic Measurements
                    </p>
                    <p className="mt-1">
                      Mahalanobis distance:{" "}
                      <span className="font-semibold">
                        {result.ood_metrics.mahalanobis_distance}
                      </span>{" "}
                      (limit {result.ood_metrics.mahalanobis_threshold}) • PCA residual:{" "}
                      <span className="font-semibold">
                        {result.ood_metrics.pca_residual}
                      </span>{" "}
                      (limit {result.ood_metrics.pca_residual_threshold})
                    </p>
                    <p className="mt-1 text-gray-500">
                      OOD detection checks statistical distance from training photos and does not verify botanical identity.
                    </p>
                  </div>
                )}

                {result.image_dimensions && (
                  <p className="flex items-center gap-2 text-xs text-gray-600">
                    <CheckCircle2 size={14} className="text-amber-700" />
                    Processed input image: {result.image_dimensions.width} ×{" "}
                    {result.image_dimensions.height}px
                  </p>
                )}

                {user?.role === "farmer" && (
                  <div>
                    <button
                      type="button"
                      disabled
                      className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-gray-300 bg-gray-100 py-2.5 text-sm font-bold text-gray-500 opacity-75"
                    >
                      Use Predicted Grade in Add Lot <ArrowRight size={16} />
                    </button>
                    <p className="mt-1.5 text-center text-xs text-gray-500">
                      Disabled because this image is unsupported or out of distribution.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 space-y-5">
                <div className="rounded-2xl bg-[#203d2e] p-5 text-white">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-widest text-[#dfbd70]">
                      CNN Predicted Grade
                    </span>
                    <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold">
                      {modelInfo?.architecture || "mobilenet_v2"}
                    </span>
                  </div>
                  <p className="mt-2 text-3xl font-bold">{result.predicted_grade}</p>
                  <div className="mt-3 flex items-center justify-between text-sm">
                    <span className="text-white/80">Model Confidence</span>
                    <span className="font-bold text-[#dfbd70]">
                      {result.confidence}%
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full bg-[#dfbd70]"
                      style={{ width: `${Math.min(100, result.confidence)}%` }}
                    />
                  </div>
                </div>

                {result.class_probabilities && (
                  <div>
                    <h3 className="mb-2.5 text-sm font-bold text-[#203d2e]">
                      Class Probability Distribution
                    </h3>
                    <div className="space-y-2.5">
                      {Object.entries(result.class_probabilities).map(([cls, pct]) => (
                        <div key={cls} className="rounded-xl bg-[#f5f2e8] p-3">
                          <div className="flex items-center justify-between text-xs font-bold text-[#203d2e]">
                            <span>{cls}</span>
                            <span className="text-[#315d3d]">{pct}%</span>
                          </div>
                          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#e5dfcf]">
                            <div
                              className="h-full rounded-full bg-[#315d3d]"
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {result.image_dimensions && (
                  <p className="flex items-center gap-2 text-xs text-gray-600">
                    <CheckCircle2 size={14} className="text-[#315d3d]" />
                    Processed input image: {result.image_dimensions.width} ×{" "}
                    {result.image_dimensions.height}px
                  </p>
                )}

                <p className="rounded-xl bg-[#faf8f2] p-3 text-xs text-gray-600 border border-[#e5dfcf]">
                  {supportedInputScope}
                </p>

                {modelInfo?.per_class_metrics && (
                  <div>
                    <h3 className="mb-2 text-sm font-bold text-[#203d2e]">
                      Validation Per-Class Metrics
                    </h3>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {Object.entries(modelInfo.per_class_metrics).map(([cls, m]) => (
                        <div key={cls} className="rounded-xl bg-[#faf8f2] p-2.5 border border-[#e5dfcf]">
                          <p className="font-bold text-[#203d2e]">{cls}</p>
                          <p className="mt-0.5 text-gray-600">
                            P: {(m.precision * 100).toFixed(0)}% • R: {(m.recall * 100).toFixed(0)}% • F1:{" "}
                            {(m.f1_score * 100).toFixed(0)}%
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {user?.role === "farmer" && (
                  <button
                    type="button"
                    disabled={!isSupportedResult}
                    onClick={() =>
                      navigate("/add-lot", {
                        state: { predictedGrade: result.predicted_grade },
                      })
                    }
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#315d3d] bg-[#e9f0e7] py-2.5 text-sm font-bold text-[#315d3d] hover:bg-[#dce8d9] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Use Predicted Grade in Add Lot <ArrowRight size={16} />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
