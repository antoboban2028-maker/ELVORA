import { useState } from "react";
import {
  AlertTriangle,
  Cpu,
  Database,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch, extractErrorMessage, parseJsonSafe } from "./api";
import { ActualVsPredictedChart } from "./PriceCharts";

const GRADE_OPTIONS = ["Premium", "Standard", "Substandard", "Defects"];

const EMPTY_RECORD_FORM = {
  auction_date: new Date().toISOString().split("T")[0],
  grade: "Premium",
  location: "",
  quantity_kg: "",
  actual_price_per_kg: "",
  moisture_pct: "",
  lot_reference: "",
};

export default function AdminPriceRecordsSection({
  overview,
  records = [],
  filters,
  setFilters,
  onResetFilters,
  onRefresh,
  onFeedback,
}) {
  const [modalRecord, setModalRecord] = useState(null);
  const [recordForm, setRecordForm] = useState(EMPTY_RECORD_FORM);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [training, setTraining] = useState(false);

  const isTrained = Boolean(overview?.model_trained);
  const dsStatus = overview?.dataset_status;
  const modelInfo = overview?.model_info;
  const metrics = modelInfo?.metrics;
  const actualVsPredicted = modelInfo?.actual_vs_predicted || [];
  const locationSummary = overview?.location_summary || [];
  const gradeSummary = overview?.grade_summary || [];

  const openAddModal = () => {
    setRecordForm({
      ...EMPTY_RECORD_FORM,
      auction_date: new Date().toISOString().split("T")[0],
    });
    setModalRecord({ mode: "add" });
  };

  const openEditModal = (rec) => {
    setRecordForm({
      auction_date: rec.auction_date || "",
      grade: rec.grade || "Premium",
      location: rec.location || "",
      quantity_kg: rec.quantity_kg || "",
      actual_price_per_kg: rec.actual_price_per_kg || "",
      moisture_pct: rec.moisture_pct ?? "",
      lot_reference: rec.lot_reference || "",
    });
    setModalRecord({ mode: "edit", id: rec.id });
  };

  const handleSaveRecord = async (e) => {
    e.preventDefault();
    setSaving(true);
    if (onFeedback) onFeedback(null);

    const payload = {
      auction_date: recordForm.auction_date,
      grade: recordForm.grade,
      location: recordForm.location.trim(),
      quantity_kg: recordForm.quantity_kg,
      actual_price_per_kg: recordForm.actual_price_per_kg,
      moisture_pct:
        recordForm.moisture_pct === "" ? null : recordForm.moisture_pct,
      lot_reference: recordForm.lot_reference.trim(),
    };

    try {
      const url =
        modalRecord.mode === "add"
          ? "/api/price-prediction/admin/records/"
          : `/api/price-prediction/admin/records/${modalRecord.id}/`;
      const method = modalRecord.mode === "add" ? "POST" : "PATCH";

      const res = await apiFetch(url, {
        method,
        body: JSON.stringify(payload),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          extractErrorMessage(data, "Unable to save historical auction record.")
        );
      }

      setModalRecord(null);
      if (onFeedback) {
        onFeedback({
          type: "success",
          text:
            modalRecord.mode === "add"
              ? "Historical auction price record added."
              : data.message || "Historical auction price record updated.",
        });
      }
      if (onRefresh) await onRefresh();
    } catch (err) {
      if (onFeedback) onFeedback({ type: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRecord = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    if (onFeedback) onFeedback(null);
    try {
      const res = await apiFetch(
        `/api/price-prediction/admin/records/${deleteTarget.id}/`,
        { method: "DELETE" }
      );
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          extractErrorMessage(data, "Failed to delete price record.")
        );
      }
      setDeleteTarget(null);
      if (onFeedback) {
        onFeedback({
          type: "success",
          text: data.message || "Record deleted.",
        });
      }
      if (onRefresh) await onRefresh();
    } catch (err) {
      if (onFeedback) onFeedback({ type: "error", text: err.message });
    } finally {
      setDeleting(false);
    }
  };

  const handleTrainModel = async () => {
    setTraining(true);
    if (onFeedback) onFeedback(null);
    try {
      const res = await apiFetch("/api/price-prediction/admin/train/", {
        method: "POST",
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(extractErrorMessage(data, "Model training aborted."));
      }
      if (onFeedback) {
        onFeedback({ type: "success", text: data.message });
      }
      if (onRefresh) await onRefresh();
    } catch (err) {
      if (onFeedback) onFeedback({ type: "error", text: err.message });
    } finally {
      setTraining(false);
    }
  };

  const hasFilters = Boolean(
    filters.search ||
      filters.grade !== "all" ||
      filters.location !== "all" ||
      filters.start_date ||
      filters.end_date
  );

  return (
    <div className="space-y-8">
      {/* Training & Model Evaluation Control */}
      <section className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-2xl bg-[#e9f0e7] p-3 text-[#315d3d]">
              <Cpu size={24} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-[#203d2e]">
                Regression Model Training &amp; Validation
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-gray-600">
                Available verified records:{" "}
                <strong className="text-[#203d2e]">
                  {dsStatus?.total_records ?? 0}
                </strong>{" "}
                /{" "}
                <strong>{dsStatus?.min_required_records ?? 15}</strong> minimum
                required before training. Compares RandomForest, ExtraTrees, and Ridge using cross-validation and evaluates on a 20% held-out split.
              </p>
              {!dsStatus?.ready && dsStatus?.issues?.length > 0 && (
                <p className="mt-1.5 text-xs font-semibold text-amber-800">
                  {dsStatus.issues.join(" ")}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleTrainModel}
            disabled={training || !dsStatus?.ready}
            className="inline-flex items-center gap-2 rounded-xl bg-[#315d3d] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#244a30] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw size={15} className={training ? "animate-spin" : ""} />
            {training
              ? "Training & Evaluating..."
              : isTrained
              ? "Retrain & Re-evaluate Model"
              : "Train & Evaluate Model"}
          </button>
        </div>

        {isTrained && modelInfo && (
          <div className="mt-5 space-y-5 border-t border-[#e5dfcf] pt-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-2xl bg-[#faf8f2] p-3.5 text-xs">
                <p className="text-gray-500">Selected Regressor</p>
                <p className="mt-1 font-bold text-[#203d2e]">
                  {modelInfo.algorithm}
                </p>
              </div>
              <div className="rounded-2xl bg-[#faf8f2] p-3.5 text-xs">
                <p className="text-gray-500">Train / Test Split</p>
                <p className="mt-1 font-bold text-[#203d2e]">
                  {modelInfo.train_size} / {modelInfo.test_size} records
                </p>
              </div>
              <div className="rounded-2xl bg-[#faf8f2] p-3.5 text-xs">
                <p className="text-gray-500">Test MAE</p>
                <p className="mt-1 font-bold text-[#315d3d]">
                  ₹{metrics?.mae}/kg
                </p>
              </div>
              <div className="rounded-2xl bg-[#faf8f2] p-3.5 text-xs">
                <p className="text-gray-500">Test RMSE</p>
                <p className="mt-1 font-bold text-[#315d3d]">
                  ₹{metrics?.rmse}/kg
                </p>
              </div>
              <div className="rounded-2xl bg-[#faf8f2] p-3.5 text-xs">
                <p className="text-gray-500">Test R² Score</p>
                <p className="mt-1 font-bold text-[#203d2e]">
                  {metrics?.r2 ?? "N/A"}
                </p>
              </div>
            </div>

            {modelInfo.candidate_cv_results && (
              <div className="rounded-2xl bg-[#f5f2e8] p-4 text-xs">
                <p className="mb-2 font-bold text-[#203d2e]">
                  Cross-Validation Candidate Comparison ({modelInfo.cv_folds}-Fold CV)
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {Object.entries(modelInfo.candidate_cv_results).map(
                    ([algo, res]) => (
                      <div
                        key={algo}
                        className={`rounded-xl border px-3 py-2 ${
                          algo === modelInfo.algorithm
                            ? "border-[#315d3d] bg-white font-semibold"
                            : "border-[#e5dfcf] bg-white/70"
                        }`}
                      >
                        <p className="text-[#203d2e]">
                          {algo} {algo === modelInfo.algorithm ? "(Selected)" : ""}
                        </p>
                        <p className="text-gray-600">
                          CV MAE: ₹{res.cv_mae} • CV RMSE: ₹{res.cv_rmse}
                        </p>
                      </div>
                    )
                  )}
                </div>
              </div>
            )}

            {actualVsPredicted.length > 0 && (
              <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
                <ActualVsPredictedChart points={actualVsPredicted} />
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#e5dfcf] uppercase text-gray-500">
                        <th className="py-2 pr-3">Date / Grade</th>
                        <th className="py-2 pr-3">Actual</th>
                        <th className="py-2 pr-3">Predicted</th>
                        <th className="py-2">Abs Error</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0ebe0]">
                      {actualVsPredicted.map((row, idx) => (
                        <tr key={idx}>
                          <td className="py-2 pr-3 font-semibold text-[#203d2e]">
                            {row.auction_date} • {row.grade}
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
            )}
          </div>
        )}
      </section>

      {/* Filters & Historical Auction Price Records */}
      <section className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Database size={20} className="text-[#315d3d]" />
            <div>
              <h2 className="text-xl font-bold text-[#203d2e]">
                Historical Auction Price Records ({records.length})
              </h2>
              <p className="text-xs text-gray-500">
                Add, filter, edit, and audit verified historical cardamom auction records.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 rounded-xl bg-[#315d3d] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#244a30]"
          >
            <Plus size={16} /> Add Auction Record
          </button>
        </div>

        {/* Filter Bar */}
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative sm:col-span-2">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              value={filters.search}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, search: e.target.value }))
              }
              placeholder="Search location, reference, or grade..."
              className="w-full rounded-xl border border-[#d6cfb8] bg-[#faf8f2] py-2 pl-9 pr-3 text-xs outline-none focus:border-[#315d3d] focus:bg-white"
            />
          </div>

          <select
            value={filters.grade}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, grade: e.target.value }))
            }
            aria-label="Filter records by grade"
            className="rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2 text-xs outline-none focus:border-[#315d3d]"
          >
            <option value="all">All Grades</option>
            {GRADE_OPTIONS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            value={filters.location}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, location: e.target.value }))
            }
            aria-label="Filter records by location"
            className="rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2 text-xs outline-none focus:border-[#315d3d]"
          >
            <option value="all">All Locations</option>
            {(overview?.locations || []).map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={filters.start_date}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, start_date: e.target.value }))
            }
            aria-label="Filter start date"
            className="rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2 text-xs outline-none focus:border-[#315d3d]"
          />

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={filters.end_date}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, end_date: e.target.value }))
              }
              aria-label="Filter end date"
              className="w-full rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2 text-xs outline-none focus:border-[#315d3d]"
            />
            {hasFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                title="Clear filters"
                className="shrink-0 rounded-xl border border-[#d6cfb8] bg-[#f5f2e8] p-2 text-[#315d3d] hover:bg-[#eae6d8]"
              >
                <RotateCcw size={14} />
              </button>
            )}
          </div>
        </div>

        {records.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#d6cfb8] bg-[#faf8f2] p-10 text-center text-sm text-gray-500">
            {hasFilters
              ? "No historical auction records match your filter criteria."
              : "No historical auction price records stored yet. Add verified auction records to build reports and train the regression model."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#e5dfcf] text-xs uppercase text-gray-500">
                  <th className="py-3 pr-4">Date</th>
                  <th className="py-3 pr-4">Grade</th>
                  <th className="py-3 pr-4">Location</th>
                  <th className="py-3 pr-4">Quantity (kg)</th>
                  <th className="py-3 pr-4">Actual Price</th>
                  <th className="py-3 pr-4">Moisture</th>
                  <th className="py-3 pr-4">Reference</th>
                  <th className="py-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0ebe0]">
                {records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[#faf8f2]">
                    <td className="py-3 pr-4 font-semibold text-[#203d2e]">
                      {rec.auction_date}
                    </td>
                    <td className="py-3 pr-4">
                      <span className="rounded-full bg-[#e9f0e7] px-2.5 py-0.5 text-xs font-bold text-[#315d3d]">
                        {rec.grade}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-gray-700">{rec.location}</td>
                    <td className="py-3 pr-4">{rec.quantity_kg} kg</td>
                    <td className="py-3 pr-4 font-bold text-[#315d3d]">
                      ₹{rec.actual_price_per_kg}/kg
                    </td>
                    <td className="py-3 pr-4 text-gray-600">
                      {rec.moisture_pct !== null && rec.moisture_pct !== undefined
                        ? `${rec.moisture_pct}%`
                        : "—"}
                    </td>
                    <td className="py-3 pr-4 text-gray-500">
                      {rec.lot_reference || "—"}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(rec)}
                          className="rounded-lg border border-[#315d3d] px-2.5 py-1 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                        >
                          <Pencil size={12} className="inline mr-1" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(rec)}
                          className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700 hover:bg-red-100"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Historical Price Reports by Grade & Location */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
          <h3 className="mb-4 text-lg font-bold text-[#203d2e]">
            Historical Price Report by Grade
          </h3>
          {gradeSummary.every((g) => g.count === 0) ? (
            <p className="rounded-2xl bg-[#f5f2e8] p-5 text-center text-xs text-gray-500">
              No grade report data yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#e5dfcf] text-xs uppercase text-gray-500">
                    <th className="py-2 pr-3">Grade</th>
                    <th className="py-2 pr-3">Records</th>
                    <th className="py-2 pr-3">Avg Price</th>
                    <th className="py-2">Min–Max</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0ebe0]">
                  {gradeSummary.map((g) => (
                    <tr key={g.grade}>
                      <td className="py-2.5 pr-3 font-bold text-[#203d2e]">
                        {g.grade}
                      </td>
                      <td className="py-2.5 pr-3">{g.count}</td>
                      <td className="py-2.5 pr-3 font-bold text-[#315d3d]">
                        {g.avg_price !== null ? `₹${g.avg_price}/kg` : "—"}
                      </td>
                      <td className="py-2.5 text-gray-600">
                        {g.min_price !== null
                          ? `₹${g.min_price}–₹${g.max_price}`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
          <h3 className="mb-4 text-lg font-bold text-[#203d2e]">
            Historical Price Report by Location
          </h3>
          {locationSummary.length === 0 ? (
            <p className="rounded-2xl bg-[#f5f2e8] p-5 text-center text-xs text-gray-500">
              No location report data yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#e5dfcf] text-xs uppercase text-gray-500">
                    <th className="py-2 pr-3">Market Location</th>
                    <th className="py-2 pr-3">Records</th>
                    <th className="py-2 pr-3">Volume</th>
                    <th className="py-2">Avg Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0ebe0]">
                  {locationSummary.map((loc) => (
                    <tr key={loc.location}>
                      <td className="py-2.5 pr-3 font-bold text-[#203d2e]">
                        {loc.location}
                      </td>
                      <td className="py-2.5 pr-3">{loc.count}</td>
                      <td className="py-2.5 pr-3">{loc.total_quantity_kg} kg</td>
                      <td className="py-2.5 font-bold text-[#315d3d]">
                        ₹{loc.avg_price}/kg
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Add / Edit Historical Record Modal */}
      {modalRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#e5dfcf] pb-3">
              <h3 className="text-xl font-bold text-[#203d2e]">
                {modalRecord.mode === "add"
                  ? "Add Historical Auction Price"
                  : "Edit Historical Auction Price"}
              </h3>
              <button
                type="button"
                onClick={() => setModalRecord(null)}
                className="rounded-xl p-1.5 text-gray-500 hover:bg-[#f5f2e8]"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveRecord} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#203d2e]">
                    Auction Date
                  </label>
                  <input
                    type="date"
                    max={new Date().toISOString().split("T")[0]}
                    required
                    value={recordForm.auction_date}
                    onChange={(e) =>
                      setRecordForm((prev) => ({
                        ...prev,
                        auction_date: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-[#d6cfb8] px-3.5 py-2.5 text-sm outline-none focus:border-[#315d3d]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#203d2e]">
                    Grade
                  </label>
                  <select
                    value={recordForm.grade}
                    onChange={(e) =>
                      setRecordForm((prev) => ({
                        ...prev,
                        grade: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-[#d6cfb8] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#315d3d]"
                  >
                    {GRADE_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#203d2e]">
                    Market Location
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Vandanmedu, Idukki"
                    value={recordForm.location}
                    onChange={(e) =>
                      setRecordForm((prev) => ({
                        ...prev,
                        location: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-[#d6cfb8] px-3.5 py-2.5 text-sm outline-none focus:border-[#315d3d]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#203d2e]">
                    Quantity (kg)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="e.g. 250"
                    value={recordForm.quantity_kg}
                    onChange={(e) =>
                      setRecordForm((prev) => ({
                        ...prev,
                        quantity_kg: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-[#d6cfb8] px-3.5 py-2.5 text-sm outline-none focus:border-[#315d3d]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#203d2e]">
                    Actual Auction Price (₹/kg)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="e.g. 2650"
                    value={recordForm.actual_price_per_kg}
                    onChange={(e) =>
                      setRecordForm((prev) => ({
                        ...prev,
                        actual_price_per_kg: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-[#d6cfb8] px-3.5 py-2.5 text-sm outline-none focus:border-[#315d3d]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#203d2e]">
                    Moisture % (optional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    placeholder="e.g. 10.5"
                    value={recordForm.moisture_pct}
                    onChange={(e) =>
                      setRecordForm((prev) => ({
                        ...prev,
                        moisture_pct: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-[#d6cfb8] px-3.5 py-2.5 text-sm outline-none focus:border-[#315d3d]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#203d2e]">
                  Auction / Lot Reference (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Spices Board E-Auction Lot #204"
                  value={recordForm.lot_reference}
                  onChange={(e) =>
                    setRecordForm((prev) => ({
                      ...prev,
                      lot_reference: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-[#d6cfb8] px-3.5 py-2.5 text-sm outline-none focus:border-[#315d3d]"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalRecord(null)}
                  className="flex-1 rounded-xl border border-[#e5dfcf] py-2.5 text-sm font-semibold text-[#233d2e] hover:bg-[#f5f2e8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-2.5 text-sm font-bold text-white hover:bg-[#244a30] disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      Saving...
                    </>
                  ) : modalRecord.mode === "add" ? (
                    "Save Record"
                  ) : (
                    "Update Record"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center gap-3 text-red-600">
              <div className="rounded-full bg-red-100 p-2.5">
                <AlertTriangle size={22} />
              </div>
              <h3 className="text-xl font-bold text-[#203d2e]">
                Delete Historical Record
              </h3>
            </div>
            <p className="mt-4 text-sm text-gray-600">
              Delete auction record from{" "}
              <strong className="text-[#203d2e]">
                {deleteTarget.auction_date}
              </strong>{" "}
              ({deleteTarget.grade}, {deleteTarget.location}, ₹
              {deleteTarget.actual_price_per_kg}/kg)?
            </p>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="flex-1 rounded-xl border border-[#e5dfcf] py-2.5 text-sm font-semibold text-[#233d2e] hover:bg-[#f5f2e8]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteRecord}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
