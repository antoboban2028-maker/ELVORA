import { useState } from "react";
import { X, Loader2, Save, Upload } from "lucide-react";
import { apiFetch, extractErrorMessage, parseJsonSafe } from "./api";

const GRADE_OPTIONS = [
  "",
  "Premium",
  "Standard",
  "Substandard",
  "Defects",
];

function toLocalDateTimeInput(isoStr) {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export default function EditLotModal({ lot, onClose, onSaved }) {
  const [form, setForm] = useState({
    lot_name: lot.lot_name || "",
    quantity: lot.quantity || "",
    price_per_kg: lot.price_per_kg || "",
    harvest_date: lot.harvest_date || "",
    moisture: lot.moisture || "",
    location: lot.location || "",
    grade: lot.grade || "",
    auction_end_time: toLocalDateTimeInput(lot.auction_end_time),
    description: lot.description || "",
    image: null,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleChange = (e) => {
    const { name, value, files } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: files ? files[0] : value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");

    const data = new FormData();
    Object.entries(form).forEach(([key, value]) => {
      if (key === "image") {
        if (value) data.append(key, value);
      } else if (key === "auction_end_time") {
        if (value) data.append(key, new Date(value).toISOString());
      } else if (value !== null && value !== undefined) {
        data.append(key, value);
      }
    });

    try {
      const response = await apiFetch(`/api/lots/${lot.id}/`, {
        method: "PATCH",
        body: data,
      });
      const result = await parseJsonSafe(response);
      if (!response.ok) {
        throw new Error(extractErrorMessage(result, "Unable to update lot."));
      }
      onSaved(result.message || "Lot updated successfully.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="mb-5 flex items-center justify-between border-b border-[#e5dfcf] pb-4">
          <div>
            <h2 className="text-xl font-bold text-[#203d2e]">Edit Pending Lot</h2>
            <p className="text-xs text-gray-500">
              Only pending lots can be updated before admin review.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-gray-500 hover:bg-[#f5f2e8]"
          >
            <X size={20} />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
              Lot Name
            </label>
            <input
              name="lot_name"
              required
              value={form.lot_name}
              onChange={handleChange}
              className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 outline-none focus:border-[#315d3d]"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                Quantity (kg)
              </label>
              <input
                type="number"
                name="quantity"
                step="0.01"
                min="0.01"
                required
                value={form.quantity}
                onChange={handleChange}
                className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 outline-none focus:border-[#315d3d]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                Expected Price (₹/kg)
              </label>
              <input
                type="number"
                name="price_per_kg"
                step="0.01"
                min="0.01"
                required
                value={form.price_per_kg}
                onChange={handleChange}
                className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 outline-none focus:border-[#315d3d]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                Harvest Date
              </label>
              <input
                type="date"
                name="harvest_date"
                required
                value={form.harvest_date}
                onChange={handleChange}
                className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 outline-none focus:border-[#315d3d]"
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
                required
                value={form.moisture}
                onChange={handleChange}
                className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 outline-none focus:border-[#315d3d]"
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
                placeholder="e.g. Idukki, Kerala"
                className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 outline-none focus:border-[#315d3d]"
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
                className="w-full rounded-xl border border-[#d6cfb8] bg-white px-4 py-2.5 outline-none focus:border-[#315d3d]"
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
              className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 outline-none focus:border-[#315d3d]"
            />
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
              className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 outline-none focus:border-[#315d3d]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
              Replace Cardamom Image (optional)
            </label>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-[#c7d7c5] bg-[#faf8f2] p-4 hover:bg-[#e9f0e7]/50">
              <Upload className="text-[#315d3d]" size={18} />
              <span className="text-sm text-gray-600">
                {form.image ? form.image.name : "Choose a new image to replace current one"}
              </span>
              <input
                type="file"
                name="image"
                accept="image/*"
                onChange={handleChange}
                className="hidden"
              />
            </label>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="flex-1 rounded-xl border border-[#e5dfcf] py-2.5 text-sm font-semibold text-[#233d2e] hover:bg-[#f5f2e8]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-2.5 text-sm font-bold text-white hover:bg-[#244a30] disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save size={16} />
                  Save Changes
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
