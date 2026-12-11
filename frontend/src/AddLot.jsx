import { useEffect, useState } from "react";
import { useNavigate, Link, useLocation } from "react-router-dom";
import { ArrowLeft, Upload, Leaf, Loader2, ScanLine, LineChart } from "lucide-react";
import Navbar from "./Navbar";
import {
  apiFetch,
  clearAuthTokens,
  extractErrorMessage,
  parseJsonSafe,
} from "./api";

const GRADE_OPTIONS = [
  "",
  "Grade A",
  "Grade B",
  "Grade C",
  "AGEB (Alleppey Green Extra Bold)",
  "AGB (Alleppey Green Bold)",
  "AGS (Alleppey Green Superior)",
  "Mixed / Standard",
];

export default function AddLot() {
  const navigate = useNavigate();
  const routerLocation = useLocation();
  const initialGrade = routerLocation.state?.predictedGrade || "";

  const [role, setRole] = useState("farmer");
  const [form, setForm] = useState({
    lot_name: "",
    quantity: "",
    price_per_kg: "",
    harvest_date: "",
    moisture: "",
    location: "",
    grade: initialGrade,
    auction_end_time: "",
    description: "",
    image: null,
  });

  const [previewUrl, setPreviewUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const token = localStorage.getItem("access_token");
    if (!token) {
      navigate("/login");
      return;
    }

    apiFetch("/api/accounts/profile/")
      .then(async (res) => {
        if (res.status === 401) {
          clearAuthTokens();
          navigate("/login");
          return;
        }
        if (res.ok) {
          const data = await res.json();
          setRole(data.role);
          if (data.role !== "farmer" && data.role !== "admin") {
            navigate("/dashboard");
          }
        }
      })
      .catch(() => {});
  }, [navigate]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleChange = (e) => {
    const { name, value, files } = e.target;
    if (files && files[0]) {
      const file = files[0];
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(file));
      setForm((prev) => ({ ...prev, [name]: file }));
    } else {
      setForm((prev) => ({ ...prev, [name]: value }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    const data = new FormData();
    Object.entries(form).forEach(([key, value]) => {
      if (value !== null && value !== "") {
        if (key === "auction_end_time") {
          data.append(key, new Date(value).toISOString());
        } else {
          data.append(key, value);
        }
      }
    });

    try {
      const response = await apiFetch("/api/lots/create/", {
        method: "POST",
        body: data,
      });

      const result = await parseJsonSafe(response);

      if (response.ok) {
        navigate("/dashboard", {
          state: { message: "Cardamom lot submitted for admin approval!" },
        });
      } else {
        setError(extractErrorMessage(result, "Unable to submit cardamom lot."));
      }
    } catch {
      setError("Unable to connect to server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role={role} />

      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <Link
          to="/dashboard"
          className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-[#315d3d] hover:underline"
        >
          <ArrowLeft size={17} />
          Back to Dashboard
        </Link>

        <div className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm sm:p-9">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="rounded-2xl bg-[#e9f0e7] p-3 text-[#315d3d]">
                <Leaf size={26} />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-[#203d2e]">
                  Add Cardamom Lot
                </h1>
                <p className="text-sm text-gray-500">
                  List your cardamom stock for admin approval and auction
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                to="/ai-grading"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#e9f0e7] px-3 py-2 text-xs font-bold text-[#315d3d] hover:bg-[#dce8d9]"
              >
                <ScanLine size={14} /> Try AI Grading
              </Link>
              <Link
                to="/price-prediction"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#eae6d8] px-3 py-2 text-xs font-bold text-[#7b5b1e] hover:bg-[#e1dbc6]"
              >
                <LineChart size={14} /> Price Estimator
              </Link>
            </div>
          </div>

          {error && (
            <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                Lot Name
              </label>
              <input
                name="lot_name"
                value={form.lot_name}
                onChange={handleChange}
                placeholder="Example: Idukki Green Cardamom Lot 01"
                required
                className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
              />
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Quantity (kg)
                </label>
                <input
                  type="number"
                  name="quantity"
                  step="0.01"
                  min="0.01"
                  value={form.quantity}
                  onChange={handleChange}
                  placeholder="e.g. 150"
                  required
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Expected Price per kg (₹)
                </label>
                <input
                  type="number"
                  name="price_per_kg"
                  step="0.01"
                  min="0.01"
                  value={form.price_per_kg}
                  onChange={handleChange}
                  placeholder="e.g. 2400"
                  required
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Harvest Date
                </label>
                <input
                  type="date"
                  name="harvest_date"
                  value={form.harvest_date}
                  onChange={handleChange}
                  required
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Moisture (%)
                </label>
                <input
                  type="number"
                  name="moisture"
                  step="0.01"
                  min="0"
                  max="100"
                  value={form.moisture}
                  onChange={handleChange}
                  placeholder="e.g. 11.5"
                  required
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Location
                </label>
                <input
                  name="location"
                  value={form.location}
                  onChange={handleChange}
                  placeholder="e.g. Kumily, Idukki"
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Grade
                </label>
                <select
                  name="grade"
                  value={form.grade}
                  onChange={handleChange}
                  className="w-full rounded-xl border border-[#d6cfb8] bg-white px-4 py-3 outline-none focus:border-[#315d3d]"
                >
                  {GRADE_OPTIONS.map((g) => (
                    <option key={g || "empty"} value={g}>
                      {g || "Select grade (optional)"}
                    </option>
                  ))}
                  {form.grade && !GRADE_OPTIONS.includes(form.grade) && (
                    <option value={form.grade}>{form.grade}</option>
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                Preferred Auction End Date &amp; Time (optional)
              </label>
              <input
                type="datetime-local"
                name="auction_end_time"
                value={form.auction_end_time}
                onChange={handleChange}
                className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
              />
              <p className="mt-1 text-xs text-gray-500">
                Leave blank to let the administrator set the auction window (default 3 days) upon approval.
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                Description
              </label>
              <textarea
                name="description"
                rows="3"
                value={form.description}
                onChange={handleChange}
                placeholder="Enter details about pod size, aroma, drying process..."
                className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                Cardamom Image
              </label>

              <label className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-[#c7d7c5] bg-[#faf8f2] p-5 transition hover:bg-[#e9f0e7]/60">
                <Upload className="text-[#315d3d]" />
                <span className="text-sm text-gray-600">
                  {form.image ? form.image.name : "Choose cardamom image (JPG or PNG)"}
                </span>

                <input
                  type="file"
                  name="image"
                  accept="image/*"
                  onChange={handleChange}
                  className="hidden"
                />
              </label>

              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Selected cardamom preview"
                  className="mt-3 h-48 w-full rounded-2xl border border-[#e5dfcf] object-cover"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-3.5 font-bold text-white transition hover:bg-[#244a30] disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  Submitting...
                </>
              ) : (
                "Submit Cardamom Lot"
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
