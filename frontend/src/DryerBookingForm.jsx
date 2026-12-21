import { useEffect, useState } from "react";
import { Calendar, Clock, Loader2, Package, Phone, Send } from "lucide-react";
import { apiFetch, extractErrorMessage, parseJsonSafe } from "./api";

export default function DryerBookingForm({
  dryers = [],
  initialDryerId = "",
  defaultContact = "",
  currentUserId = null,
  lockDryer = false,
  onSuccess,
  onCancel,
}) {
  const todayStr = new Date().toISOString().split("T")[0];
  const bookableDryers = dryers.filter(
    (d) =>
      d.status === "approved" &&
      d.is_active !== false &&
      (currentUserId === null || Number(d.owner) !== Number(currentUserId))
  );

  const resolvedInitialId =
    initialDryerId ||
    (bookableDryers.length > 0 ? String(bookableDryers[0].id) : "");

  const [form, setForm] = useState({
    dryer: initialDryerId ? String(initialDryerId) : "",
    booking_date: todayStr,
    preferred_time: "09:00",
    quantity_kg: "",
    contact_number: defaultContact || "",
    notes: "",
  });
  const [contactTouched, setContactTouched] = useState(false);
  const [availabilityState, setAvailabilityState] = useState({
    key: "",
    value: null,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const activeDryerId = form.dryer || resolvedInitialId;
  const effectiveContact = contactTouched
    ? form.contact_number
    : form.contact_number || defaultContact;

  const selectedDryer =
    dryers.find((d) => String(d.id) === String(activeDryerId)) || null;

  const availKey =
    activeDryerId && form.booking_date
      ? `${activeDryerId}:${form.booking_date}`
      : "";

  useEffect(() => {
    if (!availKey) return;
    let active = true;
    apiFetch(
      `/api/dryers/available/?date=${encodeURIComponent(form.booking_date)}`
    )
      .then(async (res) => {
        if (!active || !res.ok) return;
        const rows = await res.json();
        if (!Array.isArray(rows) || !active) return;
        const match = rows.find((r) => String(r.id) === String(activeDryerId));
        setAvailabilityState({
          key: availKey,
          value: match?.available_capacity_for_date ?? null,
        });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [availKey, activeDryerId, form.booking_date]);

  const dateAvailability =
    availKey && availabilityState.key === availKey
      ? availabilityState.value
      : null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === "contact_number") {
      setContactTouched(true);
    }
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const qtyNum = Number(form.quantity_kg);
  const estimatedCharge =
    selectedDryer && qtyNum > 0 && !Number.isNaN(qtyNum)
      ? (qtyNum * Number(selectedDryer.charge_per_kg)).toFixed(2)
      : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!activeDryerId) {
      setError("Please select an approved dryer.");
      return;
    }
    if (selectedDryer && Number(selectedDryer.owner) === Number(currentUserId)) {
      setError("You cannot book your own registered dryer.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await apiFetch("/api/dryers/bookings/create/", {
        method: "POST",
        body: JSON.stringify({
          dryer: Number(activeDryerId),
          booking_date: form.booking_date,
          preferred_time: form.preferred_time,
          quantity_kg: form.quantity_kg,
          contact_number: effectiveContact.trim(),
          notes: form.notes.trim(),
        }),
      });
      const data = await parseJsonSafe(response);
      if (!response.ok) {
        throw new Error(
          extractErrorMessage(data, "Unable to submit dryer booking request.")
        );
      }
      if (onSuccess) {
        onSuccess(data.message || "Dryer booking request submitted!", data.booking);
      }
    } catch (err) {
      setError(err.message || "Unable to submit booking request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      <div>
        <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
          Select Dryer
        </label>
        <select
          name="dryer"
          value={activeDryerId}
          onChange={handleChange}
          disabled={lockDryer}
          required
          className="w-full rounded-xl border border-[#d6cfb8] bg-white px-4 py-3 text-sm outline-none focus:border-[#315d3d] disabled:bg-[#f5f2e8]"
        >
          <option value="">Choose an approved dryer...</option>
          {(lockDryer ? dryers : bookableDryers).map((d) => (
            <option key={d.id} value={String(d.id)}>
              {d.dryer_name} — {d.location} (Max {d.max_capacity_kg} kg • ₹
              {d.charge_per_kg}/kg)
            </option>
          ))}
        </select>
        {!lockDryer && bookableDryers.length === 0 && (
          <p className="mt-1.5 text-xs text-amber-700">
            No third-party approved dryers are currently available to book.
          </p>
        )}
      </div>

      {selectedDryer && (
        <div className="rounded-2xl border border-[#e5dfcf] bg-[#faf8f2] p-4 text-xs text-gray-700">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[#203d2e]">
              {selectedDryer.dryer_name} ({selectedDryer.dryer_type})
            </span>
            <span className="font-bold text-[#315d3d]">
              ₹{selectedDryer.charge_per_kg}/kg
            </span>
          </div>
          <p className="mt-1">
            Location: {selectedDryer.location} • Hours:{" "}
            {selectedDryer.operating_hours}
          </p>
          <p className="mt-1">
            Max Capacity:{" "}
            <span className="font-semibold text-[#203d2e]">
              {selectedDryer.max_capacity_kg} kg
            </span>
            {dateAvailability !== null && (
              <>
                {" "}
                • Available on {form.booking_date}:{" "}
                <span className="font-bold text-[#315d3d]">
                  {dateAvailability} kg
                </span>
              </>
            )}
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-[#203d2e]">
            <Calendar size={14} className="text-[#315d3d]" />
            Booking Date
          </label>
          <input
            type="date"
            name="booking_date"
            min={todayStr}
            value={form.booking_date}
            onChange={handleChange}
            required
            className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 text-sm outline-none focus:border-[#315d3d]"
          />
        </div>

        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-[#203d2e]">
            <Clock size={14} className="text-[#315d3d]" />
            Preferred Time
          </label>
          <input
            type="time"
            name="preferred_time"
            value={form.preferred_time}
            onChange={handleChange}
            required
            className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 text-sm outline-none focus:border-[#315d3d]"
          />
        </div>

        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-[#203d2e]">
            <Package size={14} className="text-[#315d3d]" />
            Quantity (kg)
          </label>
          <input
            type="number"
            name="quantity_kg"
            step="0.01"
            min="0.01"
            max={selectedDryer ? selectedDryer.max_capacity_kg : undefined}
            value={form.quantity_kg}
            onChange={handleChange}
            placeholder="e.g. 120"
            required
            className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 text-sm outline-none focus:border-[#315d3d]"
          />
        </div>

        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-[#203d2e]">
            <Phone size={14} className="text-[#315d3d]" />
            Contact Number
          </label>
          <input
            type="tel"
            name="contact_number"
            value={effectiveContact}
            onChange={handleChange}
            placeholder="e.g. +91 9876543210"
            required
            className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 text-sm outline-none focus:border-[#315d3d]"
          />
        </div>
      </div>

      <div>
        <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
          Additional Notes (optional)
        </label>
        <textarea
          name="notes"
          rows="3"
          value={form.notes}
          onChange={handleChange}
          placeholder="Moisture level, cardamom batch details, unloading instructions..."
          className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 text-sm outline-none focus:border-[#315d3d]"
        />
      </div>

      {estimatedCharge && (
        <div className="flex items-center justify-between rounded-2xl bg-[#e9f0e7] px-4 py-3 text-sm">
          <span className="font-semibold text-[#203d2e]">
            Estimated Drying Charge
          </span>
          <span className="text-lg font-bold text-[#315d3d]">
            ₹{Number(estimatedCharge).toLocaleString("en-IN")}
          </span>
        </div>
      )}

      <div className="flex gap-3 pt-1">
        {onCancel && (
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="flex-1 rounded-xl border border-[#e5dfcf] py-3 text-sm font-semibold text-[#233d2e] hover:bg-[#f5f2e8]"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting || (!lockDryer && bookableDryers.length === 0)}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-3 text-sm font-bold text-white transition hover:bg-[#244a30] disabled:opacity-50"
        >
          {submitting ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Submitting Booking...
            </>
          ) : (
            <>
              <Send size={16} />
              Submit Booking Request
            </>
          )}
        </button>
      </div>
    </form>
  );
}
