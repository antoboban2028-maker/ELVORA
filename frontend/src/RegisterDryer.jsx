import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Flame, Loader2, Upload } from "lucide-react";
import Navbar from "./Navbar";
import DryerSubNav from "./DryerSubNav";
import {
  apiFetch,
  clearAuthTokens,
  extractErrorMessage,
  parseJsonSafe,
} from "./api";

const DRYER_TYPES = [
  "Electric Dryer",
  "Biomass / Firewood Dryer",
  "Solar Hybrid Dryer",
  "Diesel / Gas Fired Dryer",
  "Hot Air Chamber Dryer",
  "Other",
];

export default function RegisterDryer() {
  const navigate = useNavigate();
  const [role, setRole] = useState("farmer");
  const [dryerTypeChoice, setDryerTypeChoice] = useState("Electric Dryer");
  const [customDryerType, setCustomDryerType] = useState("");
  const [form, setForm] = useState({
    dryer_name: "",
    owner_name: "",
    contact_number: "",
    location: "",
    max_capacity_kg: "",
    operating_hours: "",
    charge_per_kg: "",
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
            return;
          }
          setForm((prev) => ({
            ...prev,
            owner_name: prev.owner_name || data.username || "",
            contact_number: prev.contact_number || data.phone || "",
          }));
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

  const resolvedDryerType =
    dryerTypeChoice === "Other"
      ? customDryerType.trim()
      : dryerTypeChoice;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!resolvedDryerType) {
      setError("Please specify the dryer type.");
      return;
    }

    setLoading(true);
    const data = new FormData();
    data.append("dryer_name", form.dryer_name.trim());
    data.append("owner_name", form.owner_name.trim());
    data.append("contact_number", form.contact_number.trim());
    data.append("location", form.location.trim());
    data.append("dryer_type", resolvedDryerType);
    data.append("max_capacity_kg", form.max_capacity_kg);
    data.append("operating_hours", form.operating_hours.trim());
    data.append("charge_per_kg", form.charge_per_kg);
    if (form.description.trim()) {
      data.append("description", form.description.trim());
    }
    if (form.image) {
      data.append("image", form.image);
    }

    try {
      const response = await apiFetch("/api/dryers/register/", {
        method: "POST",
        body: data,
      });
      const result = await parseJsonSafe(response);

      if (response.ok) {
        navigate("/dryers", {
          state: {
            message:
              "Dryer registered successfully and submitted for administrator approval!",
          },
        });
      } else {
        setError(extractErrorMessage(result, "Unable to register dryer."));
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

      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <Link
          to="/dryers"
          className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-[#315d3d] hover:underline"
        >
          <ArrowLeft size={17} />
          Back to Dryer Management
        </Link>

        <DryerSubNav />

        <div className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm sm:p-9">
          <div className="mb-6 flex items-center gap-3">
            <div className="rounded-2xl bg-[#e9f0e7] p-3 text-[#315d3d]">
              <Flame size={26} />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#203d2e]">
                Register Cardamom Dryer
              </h1>
              <p className="text-sm text-gray-500">
                Submit your drying facility details for admin verification and farmer bookings.
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Dryer Name
                </label>
                <input
                  name="dryer_name"
                  value={form.dryer_name}
                  onChange={handleChange}
                  placeholder="e.g. Green Valley Spice Dryer"
                  required
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Owner Name
                </label>
                <input
                  name="owner_name"
                  value={form.owner_name}
                  onChange={handleChange}
                  placeholder="e.g. Thomas Mathew"
                  required
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Contact Number
                </label>
                <input
                  type="tel"
                  name="contact_number"
                  value={form.contact_number}
                  onChange={handleChange}
                  placeholder="e.g. +91 9876543210"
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
                  required
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Dryer Type
                </label>
                <select
                  value={dryerTypeChoice}
                  onChange={(e) => setDryerTypeChoice(e.target.value)}
                  className="w-full rounded-xl border border-[#d6cfb8] bg-white px-4 py-3 outline-none focus:border-[#315d3d]"
                >
                  {DRYER_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                {dryerTypeChoice === "Other" && (
                  <input
                    type="text"
                    value={customDryerType}
                    onChange={(e) => setCustomDryerType(e.target.value)}
                    placeholder="Enter custom dryer type"
                    required
                    className="mt-2 w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 text-sm outline-none focus:border-[#315d3d]"
                  />
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Maximum Capacity (kg)
                </label>
                <input
                  type="number"
                  name="max_capacity_kg"
                  step="0.01"
                  min="0.01"
                  value={form.max_capacity_kg}
                  onChange={handleChange}
                  placeholder="e.g. 500"
                  required
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Operating Hours
                </label>
                <input
                  name="operating_hours"
                  value={form.operating_hours}
                  onChange={handleChange}
                  placeholder="e.g. 06:00 AM - 08:00 PM"
                  required
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                  Drying Charge per kg (₹)
                </label>
                <input
                  type="number"
                  name="charge_per_kg"
                  step="0.01"
                  min="0.01"
                  value={form.charge_per_kg}
                  onChange={handleChange}
                  placeholder="e.g. 25"
                  required
                  className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
                />
              </div>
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
                placeholder="Describe dryer chambers, moisture monitoring, batch turnaround time..."
                className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                Dryer Image
              </label>
              <label className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-[#c7d7c5] bg-[#faf8f2] p-5 transition hover:bg-[#e9f0e7]/60">
                <Upload className="text-[#315d3d]" />
                <span className="text-sm text-gray-600">
                  {form.image ? form.image.name : "Choose dryer image (JPG, PNG, WEBP)"}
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
                  alt="Selected dryer preview"
                  className="mt-3 h-52 w-full rounded-2xl border border-[#e5dfcf] object-cover"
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
                  Submitting Registration...
                </>
              ) : (
                "Register Dryer for Approval"
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
