import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  LineChart,
  Loader2,
  AlertTriangle,
  Database,
  TrendingUp,
  Cpu,
  RefreshCw,
} from "lucide-react";
import Navbar from "./Navbar";
import {
  apiFetch,
  clearAuthTokens,
  extractErrorMessage,
  parseJsonSafe,
} from "./api";

const GRADE_OPTIONS = [
  "Premium",
  "Standard",
  "Substandard",
  "Defects",
  "Unspecified",
];

function ActualVsPredictedChart({ points }) {
  if (!points || points.length === 0) return null;

  const width = 560;
  const height = 280;
  const padLeft = 58;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 42;

  const allValues = points.flatMap((p) => [p.actual_price, p.predicted_price]);
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const span = Math.max(100, rawMax - rawMin);
  const minVal = Math.max(0, Math.floor((rawMin - span * 0.1) / 50) * 50);
  const maxVal = Math.ceil((rawMax + span * 0.1) / 50) * 50;
  const valueRange = Math.max(1, maxVal - minVal);

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const xScale = (val) => padLeft + ((val - minVal) / valueRange) * plotW;
  const yScale = (val) => padTop + plotH - ((val - minVal) / valueRange) * plotH;

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) =>
    Math.round(minVal + t * valueRange)
  );

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full min-w-[420px] rounded-2xl border border-[#e5dfcf] bg-[#faf8f2]"
        role="img"
        aria-label="Actual versus Predicted Cardamom Price Scatter Plot"
      >
        {ticks.map((tick) => {
          const x = xScale(tick);
          const y = yScale(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#e5dfcf"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill="#5c6b5e"
              >
                ₹{tick}
              </text>
              <text
                x={x}
                y={height - padBottom + 16}
                textAnchor="middle"
                fontSize="10"
                fill="#5c6b5e"
              >
                ₹{tick}
              </text>
            </g>
          );
        })}

        {/* Ideal y = x diagonal */}
        <line
          x1={xScale(minVal)}
          y1={yScale(minVal)}
          x2={xScale(maxVal)}
          y2={yScale(maxVal)}
          stroke="#a47b32"
          strokeWidth="2"
          strokeDasharray="6 4"
        />

        {/* Actual vs Predicted points */}
        {points.map((pt, idx) => {
          const cx = xScale(pt.actual_price);
          const cy = yScale(pt.predicted_price);
          return (
            <g key={`${pt.lot_name}-${idx}`}>
              <circle
                cx={cx}
                cy={cy}
                r="6"
                fill="#315d3d"
                stroke="#ffffff"
                strokeWidth="2"
              >
                <title>
                  {pt.lot_name}: Actual ₹{pt.actual_price}/kg, Predicted ₹
                  {pt.predicted_price}/kg
                </title>
              </circle>
            </g>
          );
        })}

        <text
          x={padLeft + plotW / 2}
          y={height - 6}
          textAnchor="middle"
          fontSize="11"
          fontWeight="bold"
          fill="#203d2e"
        >
          Actual Price (₹/kg)
        </text>
        <text
          x={14}
          y={padTop + plotH / 2}
          textAnchor="middle"
          fontSize="11"
          fontWeight="bold"
          fill="#203d2e"
          transform={`rotate(-90 14 ${padTop + plotH / 2})`}
        >
          Predicted Price (₹/kg)
        </text>
      </svg>
      <p className="mt-2 text-xs text-gray-500">
        Dashed gold line represents ideal prediction (Predicted = Actual). Green dots show held-out test evaluations.
      </p>
    </div>
  );
}

export default function PricePrediction() {
  const [user, setUser] = useState(null);
  const [summary, setSummary] = useState(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [predicting, setPredicting] = useState(false);
  const [training, setTraining] = useState(false);
  const [error, setError] = useState("");
  const [trainMsg, setTrainMsg] = useState("");
  const [prediction, setPrediction] = useState(null);

  const [form, setForm] = useState({
    moisture: "11.5",
    quantity: "120",
    grade: "Premium",
    location: "Kumily, Idukki",
    expected_price_per_kg: "2500",
    harvest_month: String(new Date().getMonth() + 1),
  });

  const navigate = useNavigate();

  const loadStatus = useCallback(async () => {
    try {
      const [profileRes, histRes] = await Promise.all([
        apiFetch("/api/accounts/profile/"),
        apiFetch("/api/lots/ai/predict-price/"),
      ]);

      if (profileRes.status === 401 || histRes.status === 401) {
        clearAuthTokens();
        navigate("/login");
        return;
      }

      if (profileRes.ok) {
        setUser(await profileRes.json());
      }

      const histData = await parseJsonSafe(histRes);
      if (!histRes.ok) {
        throw new Error(
          extractErrorMessage(histData, "Unable to load price model status.")
        );
      }
      setSummary(histData);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingInitial(false);
    }
  }, [navigate]);

  useEffect(() => {
    if (!localStorage.getItem("access_token")) {
      navigate("/login");
      return;
    }
    void (async () => {
      await loadStatus();
    })();
  }, [loadStatus, navigate]);

  const handlePredict = async (e) => {
    e.preventDefault();
    setPredicting(true);
    setError("");
    setPrediction(null);

    try {
      const res = await apiFetch("/api/lots/ai/predict-price/", {
        method: "POST",
        body: JSON.stringify(form),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        if (data && typeof data.model_trained === "boolean") {
          setSummary((prev) => ({ ...(prev || {}), ...data }));
        }
        throw new Error(extractErrorMessage(data, "Price prediction failed."));
      }
      setPrediction(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setPredicting(false);
    }
  };

  const handleAdminTrain = async () => {
    setTraining(true);
    setError("");
    setTrainMsg("");
    try {
      const res = await apiFetch("/api/lots/ai/train-price/", {
        method: "POST",
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(extractErrorMessage(data, "Model training failed."));
      }
      setTrainMsg(data.message || "Random Forest model trained successfully.");
      await loadStatus();
    } catch (err) {
      setError(err.message);
    } finally {
      setTraining(false);
    }
  };

  if (loadingInitial) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f5f2e8] text-[#315d3d]">
        <Loader2 className="h-9 w-9 animate-spin" />
        <p className="font-semibold">Loading Price Prediction Engine...</p>
      </div>
    );
  }

  const isTrained = Boolean(summary?.model_trained);
  const modelInfo = prediction?.model_info || summary?.model_info;
  const metrics = modelInfo?.metrics;
  const actualVsPredicted = modelInfo?.actual_vs_predicted || [];
  const dsStatus = summary?.dataset_status;

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role={user?.role || "farmer"} />

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Link
          to={user?.role === "admin" ? "/admin-dashboard" : "/dashboard"}
          className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-[#315d3d] hover:underline"
        >
          <ArrowLeft size={17} /> Back to Dashboard
        </Link>

        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#203d2e] sm:text-3xl">
              Cardamom Price Prediction (Random Forest)
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Predict price per kg using a scikit-learn Random Forest Regressor trained on historical lot and auction records.
            </p>
          </div>
          <span
            className={`rounded-full px-4 py-1.5 text-xs font-bold uppercase tracking-wider ${
              isTrained
                ? "bg-green-100 text-green-800"
                : "border border-[#dfbd70] bg-[#fff9eb] text-[#7b5b1e]"
            }`}
          >
            {isTrained
              ? "Trained Random Forest Loaded"
              : "Untrained — Insufficient Dataset"}
          </span>
        </div>

        {/* Model Readiness Banner */}
        {isTrained ? (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
            <div className="flex items-start gap-3">
              <Cpu className="mt-0.5 shrink-0 text-[#315d3d]" size={20} />
              <div>
                <p className="font-bold">
                  {modelInfo?.model_name || "Trained Random Forest Regressor"}
                </p>
                <p className="mt-1 text-xs">
                  Trained on {modelInfo?.total_records} record(s) (Train:{" "}
                  {modelInfo?.train_size}, Test: {modelInfo?.test_size}) •{" "}
                  {modelInfo?.n_estimators} trees
                </p>
              </div>
            </div>

            {user?.role === "admin" && (
              <button
                type="button"
                onClick={handleAdminTrain}
                disabled={training || !dsStatus?.ready}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#315d3d] px-4 py-2 text-xs font-bold text-white hover:bg-[#244a30] disabled:opacity-50"
              >
                <RefreshCw size={14} className={training ? "animate-spin" : ""} />
                {training ? "Retraining..." : "Retrain Model"}
              </button>
            )}
          </div>
        ) : (
          <div className="mb-6 rounded-2xl border border-[#dfbd70] bg-[#fff9eb] p-5 text-sm text-[#6b4f18]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 shrink-0 text-[#a47b32]" size={20} />
                <div>
                  <p className="font-bold">
                    Random Forest Model Not Trained — Insufficient Historical Data
                  </p>
                  <p className="mt-1 text-xs leading-relaxed">
                    {summary?.message}
                  </p>
                  <p className="mt-2 text-xs text-[#203d2e]">
                    Available records: <strong>{dsStatus?.total_records ?? 0}</strong> /{" "}
                    <strong>{dsStatus?.min_required_records ?? 15}</strong> required (DB:{" "}
                    {dsStatus?.db_records_count ?? 0}, CSV:{" "}
                    {dsStatus?.csv_records_count ?? 0}). Run{" "}
                    <code className="font-semibold">
                      {summary?.training_command || "python backend/ml/train_price_model.py"}
                    </code>{" "}
                    once enough records are available.
                  </p>
                </div>
              </div>

              {user?.role === "admin" && (
                <button
                  type="button"
                  onClick={handleAdminTrain}
                  disabled={training || !dsStatus?.ready}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#315d3d] px-4 py-2 text-xs font-bold text-white hover:bg-[#244a30] disabled:opacity-50"
                >
                  <RefreshCw size={14} className={training ? "animate-spin" : ""} />
                  {training ? "Training..." : "Train Model"}
                </button>
              )}
            </div>
          </div>
        )}

        {trainMsg && (
          <div className="mb-6 rounded-2xl border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-800">
            {trainMsg}
          </div>
        )}

        {error && (
          <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {/* Evaluation Metrics or Database Summary */}
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <p className="text-xs font-medium text-gray-500">
              {isTrained ? "Model MAE (Test Set)" : "Available Lot Records"}
            </p>
            <p className="mt-2 text-2xl font-bold text-[#203d2e]">
              {isTrained && metrics
                ? `₹${metrics.mae}/kg`
                : summary?.sample_lots_count ?? 0}
            </p>
          </div>
          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <p className="text-xs font-medium text-gray-500">
              {isTrained ? "Model RMSE (Test Set)" : "Recorded Auction Bids"}
            </p>
            <p className="mt-2 text-2xl font-bold text-[#315d3d]">
              {isTrained && metrics
                ? `₹${metrics.rmse}/kg`
                : summary?.sample_bids_count ?? 0}
            </p>
          </div>
          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <p className="text-xs font-medium text-gray-500">
              {isTrained ? "R² Score (Test Set)" : "Avg Expected Price"}
            </p>
            <p className="mt-2 text-2xl font-bold text-[#203d2e]">
              {isTrained && metrics
                ? metrics.r2 !== null && metrics.r2 !== undefined
                  ? metrics.r2
                  : "N/A"
                : summary?.avg_expected_price != null
                ? `₹${summary.avg_expected_price}/kg`
                : "N/A"}
            </p>
          </div>
          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <p className="text-xs font-medium text-gray-500">Avg Recorded Bid</p>
            <p className="mt-2 text-2xl font-bold text-[#a47b32]">
              {summary?.avg_bid_price != null
                ? `₹${summary.avg_bid_price}/kg`
                : "No bids yet"}
            </p>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Prediction Form */}
          <form
            onSubmit={handlePredict}
            className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm"
          >
            <div className="mb-4 flex items-center gap-2.5">
              <div className="rounded-xl bg-[#e9f0e7] p-2.5 text-[#315d3d]">
                <LineChart size={22} />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#203d2e]">
                  Predict Price Per Kg
                </h2>
                <p className="text-xs text-gray-500">
                  Enter lot features for Random Forest regression inference
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Moisture (%)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  required
                  value={form.moisture}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, moisture: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 outline-none focus:border-[#315d3d]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Quantity (kg)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={form.quantity}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, quantity: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 outline-none focus:border-[#315d3d]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Grade
                </label>
                <select
                  value={form.grade}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, grade: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[#d6cfb8] bg-white px-4 py-2.5 outline-none focus:border-[#315d3d]"
                >
                  {GRADE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Location
                </label>
                <input
                  type="text"
                  value={form.location}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, location: e.target.value }))
                  }
                  placeholder="e.g. Kumily, Idukki"
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 outline-none focus:border-[#315d3d]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Base Expected Price (₹/kg)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={form.expected_price_per_kg}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      expected_price_per_kg: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 outline-none focus:border-[#315d3d]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Harvest Month (1–12)
                </label>
                <input
                  type="number"
                  min="1"
                  max="12"
                  required
                  value={form.harvest_month}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, harvest_month: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 outline-none focus:border-[#315d3d]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={predicting}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-3 font-bold text-white transition hover:bg-[#244a30] disabled:opacity-50"
            >
              {predicting ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  Running Random Forest...
                </>
              ) : (
                <>
                  <TrendingUp size={18} />
                  Predict Price per Kg
                </>
              )}
            </button>
          </form>

          {/* Prediction Output */}
          <div className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold text-[#203d2e]">
              Prediction &amp; Evaluation
            </h2>

            {!prediction ? (
              <div className="flex h-72 flex-col items-center justify-center text-center text-gray-500">
                <LineChart size={40} className="mb-3 text-[#315d3d]/40" />
                <p className="text-sm font-medium">
                  {isTrained
                    ? "Submit lot features to obtain a Random Forest price prediction and tree-ensemble uncertainty range."
                    : "Prediction is unavailable until at least 15 historical records are collected and the Random Forest model is trained."}
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="rounded-2xl bg-[#203d2e] p-5 text-white">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-widest text-[#dfbd70]">
                      Predicted Price / kg
                    </span>
                    <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold">
                      Random Forest Regressor
                    </span>
                  </div>

                  <p className="mt-2 text-3xl font-bold">
                    ₹{prediction.predicted_price_per_kg} / kg
                  </p>

                  {prediction.estimated_range && (
                    <p className="mt-1 text-xs text-white/80">
                      Ensemble spread (±1σ across trees): ₹
                      {prediction.estimated_range.low} – ₹
                      {prediction.estimated_range.high} / kg
                    </p>
                  )}

                  {prediction.estimated_total_value && (
                    <div className="mt-4 rounded-xl bg-white/10 p-3 text-sm">
                      Estimated Lot Total ({form.quantity} kg):{" "}
                      <span className="font-bold text-[#dfbd70]">
                        ₹
                        {Number(prediction.estimated_total_value).toLocaleString(
                          "en-IN"
                        )}
                      </span>
                    </div>
                  )}
                </div>

                {metrics && (
                  <div className="grid grid-cols-3 gap-3 text-center text-xs">
                    <div className="rounded-xl bg-[#f5f2e8] p-3">
                      <p className="text-gray-500">MAE</p>
                      <p className="mt-0.5 font-bold text-[#203d2e]">
                        ₹{metrics.mae}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#f5f2e8] p-3">
                      <p className="text-gray-500">RMSE</p>
                      <p className="mt-0.5 font-bold text-[#203d2e]">
                        ₹{metrics.rmse}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#f5f2e8] p-3">
                      <p className="text-gray-500">R²</p>
                      <p className="mt-0.5 font-bold text-[#315d3d]">
                        {metrics.r2 ?? "N/A"}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Actual vs Predicted Visualization (when trained model evaluation exists) */}
        {isTrained && actualVsPredicted.length > 0 && (
          <section className="mt-8 rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-bold text-[#203d2e]">
              Actual vs. Predicted Price (Held-Out Test Evaluation)
            </h2>
            <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
              <ActualVsPredictedChart points={actualVsPredicted} />

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[#e5dfcf] text-xs uppercase text-gray-500">
                      <th className="py-2 pr-3">Lot</th>
                      <th className="py-2 pr-3">Actual</th>
                      <th className="py-2 pr-3">Predicted</th>
                      <th className="py-2">Abs Error</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f0ebe0]">
                    {actualVsPredicted.map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-3 font-semibold text-[#203d2e]">
                          {row.lot_name}
                        </td>
                        <td className="py-2 pr-3">₹{row.actual_price}</td>
                        <td className="py-2 pr-3 font-bold text-[#315d3d]">
                          ₹{row.predicted_price}
                        </td>
                        <td className="py-2 text-gray-600">
                          ₹{row.absolute_error}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* Real Historical Data Table */}
        <section className="mt-8 rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <Database size={18} className="text-[#315d3d]" />
            <h2 className="text-lg font-bold text-[#203d2e]">
              Historical Database Records ({summary?.historical_records?.length || 0})
            </h2>
          </div>

          {!summary?.historical_records?.length ? (
            <p className="rounded-2xl bg-[#f5f2e8] p-6 text-center text-sm text-gray-500">
              No lot records in database yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#e5dfcf] text-xs uppercase text-gray-500">
                    <th className="py-3 pr-4">Lot Name</th>
                    <th className="py-3 pr-4">Grade</th>
                    <th className="py-3 pr-4">Qty (kg)</th>
                    <th className="py-3 pr-4">Moisture (%)</th>
                    <th className="py-3 pr-4">Expected (₹/kg)</th>
                    <th className="py-3 pr-4">Highest / Winning Bid</th>
                    <th className="py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0ebe0]">
                  {summary.historical_records.map((rec) => (
                    <tr key={rec.id} className="hover:bg-[#faf8f2]">
                      <td className="py-3 pr-4 font-semibold text-[#203d2e]">
                        {rec.lot_name}
                      </td>
                      <td className="py-3 pr-4 text-gray-600">{rec.grade}</td>
                      <td className="py-3 pr-4">{rec.quantity}</td>
                      <td className="py-3 pr-4">{rec.moisture}%</td>
                      <td className="py-3 pr-4 font-semibold">₹{rec.price_per_kg}</td>
                      <td className="py-3 pr-4 font-semibold text-[#315d3d]">
                        {rec.winning_bid
                          ? `₹${rec.winning_bid} (Sold)`
                          : rec.highest_bid
                          ? `₹${rec.highest_bid}`
                          : "—"}
                      </td>
                      <td className="py-3 capitalize">
                        <span className="rounded-full bg-[#e9f0e7] px-2.5 py-0.5 text-xs font-bold text-[#315d3d]">
                          {rec.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
