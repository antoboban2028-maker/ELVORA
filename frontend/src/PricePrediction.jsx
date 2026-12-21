import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Cpu,
  Database,
  Droplets,
  Info,
  LineChart,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import Navbar from "./Navbar";
import AdminPriceRecordsSection from "./AdminPriceRecordsSection";
import {
  GradeComparisonChart,
  HistoricalTrendChart,
} from "./PriceCharts";
import {
  apiFetch,
  clearAuthTokens,
  extractErrorMessage,
  parseJsonSafe,
} from "./api";

const GRADE_OPTIONS = ["Premium", "Standard", "Substandard", "Defects"];

const CONFIDENCE_BADGE = {
  High: "bg-green-100 text-green-800",
  Moderate: "bg-[#dfbd70] text-[#203d2e]",
  Low: "bg-amber-100 text-amber-900",
};

export default function PricePrediction() {
  const navigate = useNavigate();

  const [user, setUser] = useState(null);
  const [overview, setOverview] = useState(null);
  const [adminRecords, setAdminRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);

  const [adminTab, setAdminTab] = useState("manage");
  const [trendGradeFilter, setTrendGradeFilter] = useState("all");
  const [adminFilters, setAdminFilters] = useState({
    search: "",
    grade: "all",
    location: "all",
    start_date: "",
    end_date: "",
  });

  const [benchmarkQuery, setBenchmarkQuery] = useState({
    location: "",
    quantity: "100",
  });

  const [form, setForm] = useState({
    grade: "Premium",
    quantity_kg: "100",
    location: "Kumily, Idukki",
    moisture_pct: "",
  });
  const [predicting, setPredicting] = useState(false);
  const [prediction, setPrediction] = useState(null);
  const [predictError, setPredictError] = useState("");

  const buildFilterParams = useCallback((f, bQuery) => {
    const params = new URLSearchParams();
    if (f.search?.trim()) params.set("search", f.search.trim());
    if (f.grade && f.grade !== "all") params.set("grade", f.grade);
    if (f.location && f.location !== "all") params.set("location", f.location);
    if (f.start_date) params.set("start_date", f.start_date);
    if (f.end_date) params.set("end_date", f.end_date);
    if (bQuery?.location?.trim()) {
      params.set("benchmark_location", bQuery.location.trim());
    }
    if (bQuery?.quantity) {
      params.set("benchmark_quantity", bQuery.quantity);
    }
    return params.toString();
  }, []);

  const loadData = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      try {
        const profileRes = await apiFetch("/api/accounts/profile/");
        if (profileRes.status === 401) {
          clearAuthTokens();
          navigate("/login");
          return;
        }
        if (!profileRes.ok) {
          throw new Error("Unable to load user profile.");
        }
        const profile = await profileRes.json();
        setUser(profile);

        const qs = buildFilterParams(adminFilters, benchmarkQuery);
        const overviewUrl = qs
          ? `/api/price-prediction/overview/?${qs}`
          : "/api/price-prediction/overview/";

        const requests = [apiFetch(overviewUrl)];
        if (profile.role === "admin") {
          const recUrl = qs
            ? `/api/price-prediction/admin/records/?${qs}`
            : "/api/price-prediction/admin/records/";
          requests.push(apiFetch(recUrl));
        }

        const [ovRes, recRes] = await Promise.all(requests);
        if (ovRes.status === 401 || recRes?.status === 401) {
          clearAuthTokens();
          navigate("/login");
          return;
        }

        const ovData = await parseJsonSafe(ovRes);
        if (!ovRes.ok) {
          throw new Error(
            extractErrorMessage(ovData, "Unable to load price prediction data.")
          );
        }
        setOverview(ovData);

        if (recRes) {
          const recData = await parseJsonSafe(recRes);
          if (!recRes.ok) {
            throw new Error(
              extractErrorMessage(recData, "Unable to load historical records.")
            );
          }
          setAdminRecords(Array.isArray(recData) ? recData : []);
        }

        setError("");
      } catch (err) {
        setError(err.message || "Failed to load price prediction dashboard.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [adminFilters, benchmarkQuery, buildFilterParams, navigate]
  );

  useEffect(() => {
    if (!localStorage.getItem("access_token")) {
      navigate("/login");
      return;
    }
    void (async () => {
      await loadData(false);
    })();
  }, [loadData, navigate]);

  const handlePredict = async (e) => {
    e.preventDefault();
    setPredicting(true);
    setPredictError("");
    setPrediction(null);

    try {
      const res = await apiFetch("/api/price-prediction/predict/", {
        method: "POST",
        body: JSON.stringify({
          grade: form.grade,
          quantity_kg: form.quantity_kg,
          location: form.location.trim(),
          moisture_pct:
            form.moisture_pct === "" ? null : form.moisture_pct,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        if (data && typeof data.model_trained === "boolean") {
          setOverview((prev) => ({ ...(prev || {}), ...data }));
        }
        throw new Error(
          extractErrorMessage(data, "Unable to compute price prediction.")
        );
      }
      setPrediction(data);
    } catch (err) {
      setPredictError(err.message);
    } finally {
      setPredicting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f5f2e8] text-[#315d3d]">
        <Loader2 className="h-9 w-9 animate-spin" />
        <p className="font-semibold">Loading Cardamom Price Prediction...</p>
      </div>
    );
  }

  const role = user?.role || "farmer";
  const isTrained = Boolean(overview?.model_trained);
  const modelInfo = prediction?.model_info || overview?.model_info;
  const dsStatus = overview?.dataset_status;
  const metrics = modelInfo?.metrics;
  const gradeSummary = overview?.grade_summary || [];
  const gradeBenchmarks = overview?.grade_predicted_benchmarks || null;
  const locationSummary = overview?.location_summary || [];
  const trendSeries = overview?.trend_series || [];
  const locationsList = overview?.locations || [];
  const filteredSummary = overview?.filtered_summary;

  const renderCalculatorAndTrends = () => (
    <div className="space-y-8">
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Input Form */}
        <form
          onSubmit={handlePredict}
          className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm"
        >
          <div className="mb-5 flex items-center gap-2.5">
            <div className="rounded-xl bg-[#e9f0e7] p-2.5 text-[#315d3d]">
              <LineChart size={22} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#203d2e]">
                Estimate Cardamom Market Price
              </h2>
              <p className="text-xs text-gray-500">
                Enter lot grade, weight, market location, and optional moisture content.
              </p>
            </div>
          </div>

          {predictError && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-700">
              {predictError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-[#203d2e]">
                <Award size={14} className="text-[#a47b32]" />
                Cardamom Grade
              </label>
              <select
                value={form.grade}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, grade: e.target.value }))
                }
                className="w-full rounded-xl border border-[#d6cfb8] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#315d3d]"
              >
                {GRADE_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-[#203d2e]">
                <Package size={14} className="text-[#315d3d]" />
                Quantity (kg)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={form.quantity_kg}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, quantity_kg: e.target.value }))
                }
                placeholder="e.g. 150"
                className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 text-sm outline-none focus:border-[#315d3d]"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-[#203d2e]">
                <MapPin size={14} className="text-[#315d3d]" />
                Current Market Location
              </label>
              <input
                type="text"
                list="elvora-price-locations"
                required
                value={form.location}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, location: e.target.value }))
                }
                placeholder="e.g. Kumily, Idukki"
                className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 text-sm outline-none focus:border-[#315d3d]"
              />
              <datalist id="elvora-price-locations">
                {locationsList.map((loc) => (
                  <option key={loc} value={loc} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-[#203d2e]">
                <Droplets size={14} className="text-[#315d3d]" />
                Moisture % (optional)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={form.moisture_pct}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    moisture_pct: e.target.value,
                  }))
                }
                placeholder="Leave blank if unavailable"
                className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 text-sm outline-none focus:border-[#315d3d]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={predicting || !isTrained}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-3 text-sm font-bold text-white transition hover:bg-[#244a30] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {predicting ? (
              <>
                <Loader2 size={17} className="animate-spin" />
                Calculating Price Estimate...
              </>
            ) : (
              <>
                <TrendingUp size={17} />
                Predict Cardamom Price
              </>
            )}
          </button>

          {!isTrained && (
            <p className="mt-2.5 text-center text-xs text-amber-800">
              Disabled until at least {dsStatus?.min_required_records ?? 15} verified historical auction records are available and the model is trained.
            </p>
          )}
        </form>

        {/* Output / Confidence / Explanation */}
        <div className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-[#203d2e]">
            Prediction Output &amp; Explanation
          </h2>

          {!prediction ? (
            <div className="flex h-72 flex-col items-center justify-center text-center text-gray-500">
              <LineChart size={40} className="mb-3 text-[#315d3d]/40" />
              <p className="max-w-sm text-sm font-medium">
                {isTrained
                  ? "Submit grade, quantity, market location, and optional moisture percentage to view predicted price per kg, estimated lot value, and explanation."
                  : `No trained regression model yet (${dsStatus?.total_records ?? 0} / ${dsStatus?.min_required_records ?? 15} records). ELVORA refuses to show fabricated predictions.`}
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="rounded-2xl bg-[#203d2e] p-5 text-white">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-widest text-[#dfbd70]">
                    Predicted Market Price
                  </span>
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold">
                    {modelInfo?.algorithm}
                  </span>
                </div>

                <p className="mt-2 text-3xl font-bold">
                  ₹{Number(prediction.predicted_price_per_kg).toLocaleString("en-IN")} / kg
                </p>

                {prediction.estimated_range && (
                  <p className="mt-1 text-xs text-white/80">
                    Expected price range: ₹{prediction.estimated_range.low} – ₹
                    {prediction.estimated_range.high} / kg
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/10 px-4 py-3 text-sm">
                  <span>
                    Estimated Total Value ({prediction.quantity_kg} kg)
                  </span>
                  <span className="text-lg font-bold text-[#dfbd70]">
                    ₹
                    {Number(prediction.estimated_total_value).toLocaleString(
                      "en-IN"
                    )}
                  </span>
                </div>
              </div>

              {/* Confidence Meter */}
              {prediction.confidence && (
                <div className="rounded-2xl border border-[#e5dfcf] bg-[#faf8f2] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#203d2e]">
                      Prediction Confidence
                    </span>
                    <span
                      className={`rounded-full px-3 py-0.5 text-xs font-bold ${
                        CONFIDENCE_BADGE[prediction.confidence.label] ||
                        "bg-gray-100 text-gray-800"
                      }`}
                    >
                      {prediction.confidence.label} ({prediction.confidence.score}%)
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#e5dfcf]">
                    <div
                      className="h-full rounded-full bg-[#315d3d]"
                      style={{
                        width: `${Math.min(100, prediction.confidence.score)}%`,
                      }}
                    />
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-2 text-[11px]">
                    <span className="rounded-lg bg-white px-2.5 py-1 border border-[#e5dfcf]">
                      {prediction.confidence.location_seen_in_training
                        ? "Known Location"
                        : "Unseen Location"}
                    </span>
                    <span className="rounded-lg bg-white px-2.5 py-1 border border-[#e5dfcf]">
                      {prediction.confidence.moisture_provided
                        ? `Moisture: ${prediction.moisture_pct}%`
                        : `Moisture Imputed (${prediction.imputed_moisture_pct}%)`}
                    </span>
                  </div>
                </div>
              )}

              {/* Explanation & Caveats */}
              {prediction.explanation && (
                <div className="rounded-2xl border border-[#e5dfcf] bg-white p-4 text-xs">
                  <p className="font-bold text-[#203d2e] flex items-center gap-1.5">
                    <Info size={14} className="text-[#315d3d]" />
                    Model Explanation
                  </p>
                  <p className="mt-1.5 leading-relaxed text-gray-700">
                    {prediction.explanation.summary}
                  </p>
                  {prediction.explanation.factors?.length > 0 && (
                    <ul className="mt-2.5 list-disc space-y-1 pl-4 text-gray-600">
                      {prediction.explanation.factors.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                  {prediction.explanation.caveats?.length > 0 && (
                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
                      {prediction.explanation.caveats.map((cav) => (
                        <p key={cav}>{cav}</p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Price Trend Chart & Grade Summary */}
      <section className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#203d2e]">
              Cardamom Price Trends ({trendSeries.length} aggregated data point(s))
            </h2>
            <p className="text-xs text-gray-500">
              Historical auction price trajectory across grades alongside your predicted lot estimate.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["all", ...GRADE_OPTIONS].map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setTrendGradeFilter(g)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold capitalize transition ${
                  trendGradeFilter === g
                    ? "bg-[#315d3d] text-white"
                    : "border border-[#e5dfcf] bg-[#faf8f2] text-[#233d2e] hover:bg-[#e9f0e7]"
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <HistoricalTrendChart
          trendSeries={trendSeries}
          predictedPoint={prediction}
          activeGradeFilter={trendGradeFilter}
        />
      </section>
    </div>
  );

  const renderBuyerMarketView = () => (
    <div className="space-y-8">
      {/* Buyer Benchmark Market Filter */}
      <section className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#203d2e]">
              Predicted Market Prices by Grade
            </h2>
            <p className="text-xs text-gray-500">
              Compare grade-wise predicted prices and historical auction averages across market locations.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={benchmarkQuery.location}
              onChange={(e) =>
                setBenchmarkQuery((prev) => ({
                  ...prev,
                  location: e.target.value,
                }))
              }
              aria-label="Select benchmark market location"
              className="rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2 text-xs outline-none focus:border-[#315d3d]"
            >
              <option value="">Primary Market (Default)</option>
              {locationsList.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              step="1"
              value={benchmarkQuery.quantity}
              onChange={(e) =>
                setBenchmarkQuery((prev) => ({
                  ...prev,
                  quantity: e.target.value,
                }))
              }
              aria-label="Reference lot weight kg"
              placeholder="Qty (kg)"
              className="w-24 rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2 text-xs outline-none focus:border-[#315d3d]"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {gradeSummary.map((item) => {
            const pred = gradeBenchmarks?.[item.grade] || null;
            return (
              <div
                key={item.grade}
                className="flex flex-col justify-between rounded-2xl border border-[#e5dfcf] bg-[#faf8f2] p-5"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-[#203d2e]">
                      {item.grade}
                    </span>
                    {pred && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          CONFIDENCE_BADGE[pred.confidence_label] ||
                          "bg-gray-100 text-gray-800"
                        }`}
                      >
                        {pred.confidence_label}
                      </span>
                    )}
                  </div>

                  {pred ? (
                    <>
                      <p className="mt-3 text-2xl font-bold text-[#315d3d]">
                        ₹{pred.predicted_price_per_kg}/kg
                      </p>
                      <p className="mt-0.5 text-[11px] text-gray-500">
                        Range: ₹{pred.estimated_range.low}–₹
                        {pred.estimated_range.high}
                      </p>
                    </>
                  ) : (
                    <p className="mt-3 text-sm font-semibold text-amber-800">
                      Prediction unavailable (training needed)
                    </p>
                  )}
                </div>

                <div className="mt-4 border-t border-[#e5dfcf] pt-3 text-xs text-gray-600">
                  <p>
                    Historical Avg:{" "}
                    <strong className="text-[#203d2e]">
                      {item.avg_price !== null ? `₹${item.avg_price}/kg` : "No records"}
                    </strong>
                  </p>
                  <p className="mt-0.5">
                    Samples: <strong>{item.count}</strong>
                    {item.latest_date ? ` • Last: ${item.latest_date}` : ""}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Grade Comparison Bar Chart + Price Trend Chart */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-[#203d2e]">
            Grade-Wise Price Comparison
          </h2>
          <GradeComparisonChart
            gradeSummary={gradeSummary}
            gradePredictedBenchmarks={gradeBenchmarks}
          />
        </section>

        <section className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-[#203d2e]">
              Historical Price Trends
            </h2>
            <select
              value={trendGradeFilter}
              onChange={(e) => setTrendGradeFilter(e.target.value)}
              aria-label="Filter trend chart grade"
              className="rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-1.5 text-xs outline-none focus:border-[#315d3d]"
            >
              <option value="all">All Grades</option>
              {GRADE_OPTIONS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
          <HistoricalTrendChart
            trendSeries={trendSeries}
            activeGradeFilter={trendGradeFilter}
          />
        </section>
      </div>

      {/* Location Breakdown & Custom Buyer Estimator */}
      {locationSummary.length > 0 && (
        <section className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-[#203d2e]">
            Historical Market Comparison by Location
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#e5dfcf] text-xs uppercase text-gray-500">
                  <th className="py-2.5 pr-4">Location</th>
                  <th className="py-2.5 pr-4">Auctions</th>
                  <th className="py-2.5 pr-4">Volume</th>
                  <th className="py-2.5 pr-4">Avg Price</th>
                  <th className="py-2.5">Min–Max Range</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0ebe0]">
                {locationSummary.map((loc) => (
                  <tr key={loc.location}>
                    <td className="py-2.5 pr-4 font-bold text-[#203d2e]">
                      {loc.location}
                    </td>
                    <td className="py-2.5 pr-4">{loc.count}</td>
                    <td className="py-2.5 pr-4">{loc.total_quantity_kg} kg</td>
                    <td className="py-2.5 pr-4 font-bold text-[#315d3d]">
                      ₹{loc.avg_price}/kg
                    </td>
                    <td className="py-2.5 text-gray-600">
                      ₹{loc.min_price}–₹{loc.max_price}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {renderCalculatorAndTrends()}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role={role} />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <Link
            to={role === "admin" ? "/admin-dashboard" : "/dashboard"}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#315d3d] hover:underline"
          >
            <ArrowLeft size={17} /> Back to Dashboard
          </Link>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadData(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#e5dfcf] bg-white px-4 py-2 text-xs font-bold text-[#203d2e] hover:bg-[#faf8f2] disabled:opacity-60"
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Refreshing..." : "Refresh Data"}
          </button>
        </div>

        {/* Page Header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#203d2e] sm:text-3xl">
              AI Cardamom Price Prediction
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              {role === "admin"
                ? "Manage verified historical auction records, review price reports, and train/evaluate the regression model."
                : role === "buyer"
                ? "Inspect predicted market prices, grade-wise benchmarks, and historical cardamom auction trends."
                : "Estimate cardamom market prices, expected lot valuation, prediction confidence, and market trends."}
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
              ? `${modelInfo?.algorithm || "Regression"} Model Ready`
              : "Insufficient Historical Data"}
          </span>
        </div>

        {/* Honest Model Readiness Banner */}
        {isTrained ? (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 shrink-0 text-[#315d3d]" size={20} />
              <div>
                <p className="font-bold">
                  {modelInfo?.model_name || "Trained Regression Price Predictor"}
                </p>
                <p className="mt-1 text-xs leading-relaxed">
                  Evaluated on {modelInfo?.total_records} verified auction records (Train:{" "}
                  {modelInfo?.train_size}, Held-Out Test: {modelInfo?.test_size}) • Test MAE:{" "}
                  <strong>₹{metrics?.mae}/kg</strong> • RMSE:{" "}
                  <strong>₹{metrics?.rmse}/kg</strong> • R²:{" "}
                  <strong>{metrics?.r2 ?? "N/A"}</strong>
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="mb-6 rounded-2xl border border-[#dfbd70] bg-[#fff9eb] p-5 text-sm text-[#6b4f18]">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 shrink-0 text-[#a47b32]" size={20} />
              <div>
                <p className="font-bold">
                  More Historical Auction Records Required — Predictions Unavailable
                </p>
                <p className="mt-1 text-xs leading-relaxed">
                  {overview?.message} ELVORA does not fabricate market prices or show simulated predictions without trained model evaluation.
                </p>
                <p className="mt-2 text-xs font-semibold text-[#203d2e]">
                  Current verified records: {dsStatus?.total_records ?? 0} /{" "}
                  {dsStatus?.min_required_records ?? 15} minimum required.
                </p>
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {feedback && (
          <div
            className={`mb-6 flex items-center justify-between rounded-2xl border p-4 text-sm font-medium ${
              feedback.type === "success"
                ? "border-green-200 bg-green-50 text-green-800"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            <span>{feedback.text}</span>
            <button
              onClick={() => setFeedback(null)}
              className="ml-4 text-xs font-bold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Top Key Stats */}
        <div className="mb-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">Historical Records</span>
              <Database size={18} className="text-[#315d3d]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#203d2e]">
              {filteredSummary?.total_records ?? 0}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">Historical Avg Price</span>
              <TrendingUp size={18} className="text-[#315d3d]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#315d3d]">
              {filteredSummary?.avg_price != null
                ? `₹${filteredSummary.avg_price}/kg`
                : "No records"}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">
                {isTrained ? "Validation MAE" : "Observed Price Range"}
              </span>
              <Cpu size={18} className="text-[#a47b32]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#203d2e]">
              {isTrained && metrics
                ? `₹${metrics.mae}/kg`
                : filteredSummary?.min_price != null
                ? `₹${filteredSummary.min_price}–₹${filteredSummary.max_price}`
                : "N/A"}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">
                {isTrained ? "Validation R²" : "Traded Volume"}
              </span>
              <ShieldCheck size={18} className="text-[#315d3d]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#203d2e]">
              {isTrained && metrics
                ? metrics.r2 ?? "N/A"
                : `${filteredSummary?.total_quantity_kg ?? 0} kg`}
            </p>
          </div>
        </div>

        {/* Role-Based Views */}
        {role === "admin" ? (
          <div className="space-y-6">
            <div className="flex flex-wrap gap-2">
              {[
                ["manage", "Historical Records, Reports & ML Training"],
                ["trends", "Market Comparison & Trend Charts"],
                ["predict", "Test Price Prediction"],
              ].map(([tabKey, tabLabel]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setAdminTab(tabKey)}
                  className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                    adminTab === tabKey
                      ? "bg-[#203d2e] text-white"
                      : "border border-[#e5dfcf] bg-white text-[#233d2e] hover:bg-[#eae6d8]"
                  }`}
                >
                  {tabLabel}
                </button>
              ))}
            </div>

            {adminTab === "manage" ? (
              <AdminPriceRecordsSection
                overview={overview}
                records={adminRecords}
                filters={adminFilters}
                setFilters={setAdminFilters}
                onResetFilters={() =>
                  setAdminFilters({
                    search: "",
                    grade: "all",
                    location: "all",
                    start_date: "",
                    end_date: "",
                  })
                }
                onRefresh={() => loadData(true)}
                onFeedback={setFeedback}
              />
            ) : adminTab === "trends" ? (
              renderBuyerMarketView()
            ) : (
              renderCalculatorAndTrends()
            )}
          </div>
        ) : role === "buyer" ? (
          renderBuyerMarketView()
        ) : (
          <div className="space-y-8">
            {renderCalculatorAndTrends()}
            {gradeSummary.some((g) => g.count > 0) && (
              <section className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
                <h2 className="mb-4 text-lg font-bold text-[#203d2e]">
                  Grade-Wise Market Comparison
                </h2>
                <GradeComparisonChart
                  gradeSummary={gradeSummary}
                  gradePredictedBenchmarks={gradeBenchmarks}
                />
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
