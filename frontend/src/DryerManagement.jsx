import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CalendarPlus,
  CheckCircle,
  CheckCircle2,
  Clock,
  Flame,
  Inbox,
  Loader2,
  MapPin,
  Package,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  User,
  X,
  XCircle,
} from "lucide-react";
import Navbar from "./Navbar";
import DryerSubNav, {
  BookingStatusBadge,
  DryerStatusBadge,
} from "./DryerSubNav";
import {
  apiFetch,
  clearAuthTokens,
  extractErrorMessage,
  parseJsonSafe,
  resolveMediaUrl,
} from "./api";

export default function DryerManagement() {
  const routerLocation = useLocation();
  const navigate = useNavigate();

  const [user, setUser] = useState(null);
  const [myDryers, setMyDryers] = useState([]);
  const [ownerBookings, setOwnerBookings] = useState([]);
  const [myBookings, setMyBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(() =>
    routerLocation.state?.message
      ? { type: "success", text: routerLocation.state.message }
      : null
  );
  const [activeTab, setActiveTab] = useState(
    routerLocation.state?.activeTab || "owner-requests"
  );
  const [ownerBookingFilter, setOwnerBookingFilter] = useState("all");
  const [processingBookingId, setProcessingBookingId] = useState(null);
  const [remarksByBooking, setRemarksByBooking] = useState({});

  const [editingDryer, setEditingDryer] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmDeleteDryer, setConfirmDeleteDryer] = useState(null);
  const [deletingDryer, setDeletingDryer] = useState(false);

  const loadAll = useCallback(async () => {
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
      if (profile.role !== "farmer" && profile.role !== "admin") {
        navigate("/dashboard");
        return;
      }

      const [dryersRes, incomingRes, outgoingRes] = await Promise.all([
        apiFetch("/api/dryers/my-dryers/"),
        apiFetch("/api/dryers/bookings/owner-bookings/"),
        apiFetch("/api/dryers/bookings/my-bookings/"),
      ]);

      const [dryersData, incomingData, outgoingData] = await Promise.all([
        parseJsonSafe(dryersRes),
        parseJsonSafe(incomingRes),
        parseJsonSafe(outgoingRes),
      ]);

      if (!dryersRes.ok || !incomingRes.ok || !outgoingRes.ok) {
        throw new Error("Unable to load dryer management data.");
      }

      setMyDryers(Array.isArray(dryersData) ? dryersData : []);
      setOwnerBookings(Array.isArray(incomingData) ? incomingData : []);
      setMyBookings(Array.isArray(outgoingData) ? outgoingData : []);
      setError("");
    } catch (err) {
      setError(err.message || "Failed to load dryer management data.");
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    if (!localStorage.getItem("access_token")) {
      navigate("/login");
      return;
    }
    void (async () => {
      await loadAll();
    })();
  }, [loadAll, navigate]);

  const handleBookingAction = async (bookingId, action) => {
    setProcessingBookingId(bookingId);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/dryers/bookings/${bookingId}/action/`, {
        method: "POST",
        body: JSON.stringify({
          action,
          remarks: remarksByBooking[bookingId] || "",
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(extractErrorMessage(data, "Booking action failed."));
      }
      setFeedback({ type: "success", text: data.message });
      await loadAll();
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setProcessingBookingId(null);
    }
  };

  const openEditDryer = (dryer) => {
    setEditForm({
      dryer_name: dryer.dryer_name || "",
      owner_name: dryer.owner_name || "",
      contact_number: dryer.contact_number || "",
      location: dryer.location || "",
      dryer_type: dryer.dryer_type || "",
      max_capacity_kg: dryer.max_capacity_kg || "",
      operating_hours: dryer.operating_hours || "",
      charge_per_kg: dryer.charge_per_kg || "",
      description: dryer.description || "",
    });
    setEditingDryer(dryer);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingDryer) return;
    setSavingEdit(true);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/dryers/${editingDryer.id}/`, {
        method: "PATCH",
        body: JSON.stringify(editForm),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(extractErrorMessage(data, "Unable to update dryer."));
      }
      setEditingDryer(null);
      setFeedback({ type: "success", text: data.message });
      await loadAll();
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteDryer = async () => {
    if (!confirmDeleteDryer) return;
    setDeletingDryer(true);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/dryers/${confirmDeleteDryer.id}/`, {
        method: "DELETE",
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(extractErrorMessage(data, "Unable to delete dryer."));
      }
      setConfirmDeleteDryer(null);
      setFeedback({ type: "success", text: data.message });
      await loadAll();
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setDeletingDryer(false);
    }
  };

  const pendingIncomingCount = ownerBookings.filter(
    (b) => b.status === "pending"
  ).length;
  const filteredOwnerBookings =
    ownerBookingFilter === "all"
      ? ownerBookings
      : ownerBookings.filter((b) => b.status === ownerBookingFilter);

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role={user?.role || "farmer"} />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              to="/dashboard"
              className="mb-2 inline-flex items-center gap-2 text-sm font-semibold text-[#315d3d] hover:underline"
            >
              <ArrowLeft size={17} /> Back to Dashboard
            </Link>
            <h1 className="text-2xl font-bold text-[#203d2e] sm:text-3xl">
              Dryer Management
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Register your cardamom dryers, manage incoming farmer booking requests, or book an approved dryer.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to="/available-dryers"
              className="inline-flex items-center gap-2 rounded-xl border border-[#315d3d] bg-white px-4 py-2.5 text-sm font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
            >
              <Search size={16} /> Available Dryers
            </Link>
            <Link
              to="/register-dryer"
              className="inline-flex items-center gap-2 rounded-xl bg-[#315d3d] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#244a30]"
            >
              <Plus size={16} /> Register Dryer
            </Link>
          </div>
        </div>

        <DryerSubNav />

        {error && (
          <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {feedback && (
          <div
            className={`mb-5 flex items-center justify-between rounded-2xl border p-4 text-sm font-medium ${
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

        {/* Stats Row */}
        <section className="mb-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-sm font-medium">My Registered Dryers</span>
              <Flame size={20} className="text-[#315d3d]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[#203d2e]">
              {myDryers.length}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-sm font-medium">Incoming Bookings</span>
              <Inbox size={20} className="text-[#315d3d]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[#315d3d]">
              {ownerBookings.length}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-sm font-medium">Pending Requests</span>
              <Clock size={20} className="text-yellow-600" />
            </div>
            <p className="mt-2 text-3xl font-bold text-yellow-700">
              {pendingIncomingCount}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-sm font-medium">My Booking Requests</span>
              <CalendarPlus size={20} className="text-[#a47b32]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[#203d2e]">
              {myBookings.length}
            </p>
          </div>
        </section>

        {/* Section Tabs */}
        <div className="mb-6 flex flex-wrap gap-2">
          {[
            [
              "owner-requests",
              `Requests for My Dryers (${ownerBookings.length})`,
            ],
            ["my-dryers", `My Registered Dryers (${myDryers.length})`],
            ["my-bookings", `My Dryer Bookings (${myBookings.length})`],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                activeTab === key
                  ? "bg-[#203d2e] text-white"
                  : "border border-[#e5dfcf] bg-white text-[#233d2e] hover:bg-[#eae6d8]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-[#315d3d]">
            <Loader2 className="h-8 w-8 animate-spin" />
            <p className="text-sm font-semibold">Loading dryer workspace...</p>
          </div>
        ) : activeTab === "owner-requests" ? (
          <section>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-[#203d2e]">
                  Incoming Booking Requests for Your Dryers
                </h2>
                <p className="text-xs text-gray-500">
                  Approve, reject, or mark approved drying sessions as completed.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  "all",
                  "pending",
                  "approved",
                  "rejected",
                  "completed",
                  "cancelled",
                ].map((statusKey) => (
                  <button
                    key={statusKey}
                    type="button"
                    onClick={() => setOwnerBookingFilter(statusKey)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold capitalize transition ${
                      ownerBookingFilter === statusKey
                        ? "bg-[#315d3d] text-white"
                        : "border border-[#e5dfcf] bg-white text-[#233d2e] hover:bg-[#eae6d8]"
                    }`}
                  >
                    {statusKey}
                  </button>
                ))}
              </div>
            </div>

            {filteredOwnerBookings.length === 0 ? (
              <div className="rounded-3xl border border-[#e5dfcf] bg-white p-10 text-center text-sm text-gray-500">
                {ownerBookings.length === 0
                  ? "No farmers have requested bookings on your dryers yet."
                  : "No incoming booking requests match the selected status filter."}
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2">
                {filteredOwnerBookings.map((booking) => (
                  <div
                    key={booking.id}
                    className="flex flex-col justify-between rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-lg font-bold text-[#203d2e]">
                            {booking.dryer_name}
                          </h3>
                          <p className="text-xs font-semibold text-gray-500">
                            Requested by {booking.farmer_username}
                          </p>
                        </div>
                        <BookingStatusBadge
                          status={booking.status}
                          label={booking.status_display}
                        />
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-[#faf8f2] p-3.5 text-xs text-gray-700">
                        <p className="flex items-center gap-1.5">
                          <Calendar size={13} className="text-[#315d3d]" />
                          <span className="font-semibold">
                            {booking.booking_date}
                          </span>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <Clock size={13} className="text-[#315d3d]" />
                          <span className="font-semibold">
                            {booking.preferred_time}
                          </span>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <Package size={13} className="text-[#315d3d]" />
                          <span className="font-bold text-[#203d2e]">
                            {booking.quantity_kg} kg
                          </span>
                        </p>
                        <p className="font-bold text-[#315d3d]">
                          Est. ₹
                          {Number(booking.total_estimated_charge).toLocaleString(
                            "en-IN"
                          )}
                        </p>
                        <p className="col-span-2 flex items-center gap-1.5">
                          <Phone size={13} className="text-[#315d3d]" />
                          {booking.contact_number}
                        </p>
                      </div>

                      {booking.notes && (
                        <p className="mt-3 text-xs text-gray-600">
                          <span className="font-bold text-[#203d2e]">
                            Notes:{" "}
                          </span>
                          {booking.notes}
                        </p>
                      )}

                      {booking.owner_remarks && (
                        <p className="mt-2 rounded-xl bg-[#f5f2e8] px-3 py-2 text-xs text-gray-700">
                          <span className="font-bold">Your remarks: </span>
                          {booking.owner_remarks}
                        </p>
                      )}
                    </div>

                    {(booking.status === "pending" ||
                      booking.status === "approved") && (
                      <div className="mt-4 space-y-2.5 border-t border-[#e5dfcf] pt-4">
                        <input
                          type="text"
                          value={remarksByBooking[booking.id] || ""}
                          onChange={(e) =>
                            setRemarksByBooking((prev) => ({
                              ...prev,
                              [booking.id]: e.target.value,
                            }))
                          }
                          placeholder="Optional remarks for requester..."
                          className="w-full rounded-xl border border-[#d6cfb8] px-3 py-2 text-xs outline-none focus:border-[#315d3d]"
                        />

                        {booking.status === "pending" ? (
                          <div className="flex gap-2.5">
                            <button
                              type="button"
                              disabled={processingBookingId === booking.id}
                              onClick={() =>
                                handleBookingAction(booking.id, "approve")
                              }
                              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#315d3d] py-2 text-xs font-bold text-white hover:bg-[#244a30] disabled:opacity-50"
                            >
                              <CheckCircle size={15} /> Approve
                            </button>
                            <button
                              type="button"
                              disabled={processingBookingId === booking.id}
                              onClick={() =>
                                handleBookingAction(booking.id, "reject")
                              }
                              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-600 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                            >
                              <XCircle size={15} /> Reject
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={processingBookingId === booking.id}
                            onClick={() =>
                              handleBookingAction(booking.id, "complete")
                            }
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#203d2e] py-2 text-xs font-bold text-white hover:bg-[#315d3d] disabled:opacity-50"
                          >
                            <CheckCircle2 size={15} /> Mark Session Completed
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : activeTab === "my-dryers" ? (
          <section>
            {myDryers.length === 0 ? (
              <div className="rounded-3xl border border-[#e5dfcf] bg-white p-12 text-center shadow-sm">
                <Flame size={42} className="mx-auto mb-3 text-[#315d3d]" />
                <h2 className="text-lg font-bold text-[#203d2e]">
                  No dryers registered yet
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  Register your cardamom dryer to start receiving farmer bookings after admin approval.
                </p>
                <Link
                  to="/register-dryer"
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#315d3d] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#244a30]"
                >
                  <Plus size={16} /> Register Dryer
                </Link>
              </div>
            ) : (
              <div className="grid gap-6 md:grid-cols-2">
                {myDryers.map((dryer) => {
                  const imgSrc = resolveMediaUrl(dryer.image);
                  const canEdit = dryer.status !== "approved";
                  return (
                    <div
                      key={dryer.id}
                      className="flex flex-col justify-between overflow-hidden rounded-3xl border border-[#e5dfcf] bg-white shadow-sm"
                    >
                      <div>
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={dryer.dryer_name}
                            className="h-48 w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-36 items-center justify-center bg-[#eae6d8] text-[#315d3d]/50">
                            <Flame size={34} />
                          </div>
                        )}

                        <div className="p-6">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="text-xl font-bold text-[#203d2e]">
                                {dryer.dryer_name}
                              </h3>
                              <p className="text-xs text-gray-500">
                                {dryer.dryer_type}
                              </p>
                            </div>
                            <DryerStatusBadge
                              status={dryer.status}
                              label={dryer.status_display}
                            />
                          </div>

                          <div className="mt-4 grid grid-cols-2 gap-2 text-sm text-gray-600">
                            <p className="flex items-center gap-1">
                              <MapPin size={14} className="text-[#315d3d]" />
                              {dryer.location}
                            </p>
                            <p>
                              Capacity:{" "}
                              <span className="font-semibold text-[#203d2e]">
                                {dryer.max_capacity_kg} kg
                              </span>
                            </p>
                            <p>Hours: {dryer.operating_hours}</p>
                            <p>
                              Charge:{" "}
                              <span className="font-bold text-[#315d3d]">
                                ₹{dryer.charge_per_kg}/kg
                              </span>
                            </p>
                            <p className="col-span-2 flex items-center gap-1">
                              <User size={14} className="text-[#315d3d]" />
                              {dryer.owner_name} • {dryer.contact_number}
                            </p>
                          </div>

                          {dryer.admin_remarks && (
                            <div className="mt-3 rounded-xl border border-[#dfbd70] bg-[#fff9eb] p-3 text-xs text-[#6b4f18]">
                              <span className="font-bold">Admin Remarks: </span>
                              {dryer.admin_remarks}
                            </div>
                          )}

                          <div className="mt-3 rounded-xl bg-[#f5f2e8] px-3 py-2 text-xs font-semibold text-[#315d3d]">
                            Bookings: {dryer.booking_count || 0} total •{" "}
                            {dryer.pending_booking_count || 0} pending
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 border-t border-[#e5dfcf] bg-[#faf8f2] px-6 py-4">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditDryer(dryer)}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#315d3d] px-4 py-2 text-xs font-bold text-white hover:bg-[#244a30]"
                          >
                            <Pencil size={14} /> Edit &amp; Resubmit
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDryer(dryer)}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ) : (
          <section>
            {myBookings.length === 0 ? (
              <div className="rounded-3xl border border-[#e5dfcf] bg-white p-12 text-center shadow-sm">
                <CalendarPlus size={42} className="mx-auto mb-3 text-[#315d3d]" />
                <h2 className="text-lg font-bold text-[#203d2e]">
                  No dryer bookings requested yet
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  Browse approved cardamom dryers and submit a booking request.
                </p>
                <Link
                  to="/available-dryers"
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#315d3d] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#244a30]"
                >
                  <Search size={16} /> Browse Available Dryers
                </Link>
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2">
                {myBookings.map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-col justify-between rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-lg font-bold text-[#203d2e]">
                            {b.dryer_name}
                          </h3>
                          <p className="text-xs text-gray-500">
                            {b.dryer_location} • {b.dryer_type}
                          </p>
                        </div>
                        <BookingStatusBadge
                          status={b.status}
                          label={b.status_display}
                        />
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-[#faf8f2] p-3.5 text-xs text-gray-700">
                        <p>
                          Date:{" "}
                          <span className="font-semibold text-[#203d2e]">
                            {b.booking_date}
                          </span>
                        </p>
                        <p>
                          Time:{" "}
                          <span className="font-semibold text-[#203d2e]">
                            {b.preferred_time}
                          </span>
                        </p>
                        <p>
                          Quantity:{" "}
                          <span className="font-bold text-[#203d2e]">
                            {b.quantity_kg} kg
                          </span>
                        </p>
                        <p className="font-bold text-[#315d3d]">
                          Est. ₹
                          {Number(b.total_estimated_charge).toLocaleString(
                            "en-IN"
                          )}
                        </p>
                        <p className="col-span-2">
                          Dryer Contact: {b.dryer_owner_name} (
                          {b.dryer_contact_number})
                        </p>
                      </div>

                      {b.notes && (
                        <p className="mt-3 text-xs text-gray-600">
                          <span className="font-bold text-[#203d2e]">Notes: </span>
                          {b.notes}
                        </p>
                      )}
                      {b.owner_remarks && (
                        <p className="mt-2 rounded-xl bg-[#e9f0e7] px-3 py-2 text-xs text-[#203d2e]">
                          <span className="font-bold">Operator Remarks: </span>
                          {b.owner_remarks}
                        </p>
                      )}
                    </div>

                    {(b.status === "pending" || b.status === "approved") && (
                      <button
                        type="button"
                        disabled={processingBookingId === b.id}
                        onClick={() => handleBookingAction(b.id, "cancel")}
                        className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 py-2.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                      >
                        <XCircle size={15} /> Cancel Booking Request
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Edit Pending/Rejected Dryer Modal */}
      {editingDryer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#e5dfcf] pb-3">
              <h2 className="text-xl font-bold text-[#203d2e]">
                Edit Dryer Details
              </h2>
              <button
                type="button"
                onClick={() => setEditingDryer(null)}
                className="rounded-xl p-1.5 text-gray-500 hover:bg-[#f5f2e8]"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {[
                  ["dryer_name", "Dryer Name", "text"],
                  ["owner_name", "Owner Name", "text"],
                  ["contact_number", "Contact Number", "tel"],
                  ["location", "Location", "text"],
                  ["dryer_type", "Dryer Type", "text"],
                  ["operating_hours", "Operating Hours", "text"],
                  ["max_capacity_kg", "Max Capacity (kg)", "number"],
                  ["charge_per_kg", "Charge per kg (₹)", "number"],
                ].map(([field, label, type]) => (
                  <div key={field}>
                    <label className="mb-1 block text-xs font-semibold text-[#203d2e]">
                      {label}
                    </label>
                    <input
                      type={type}
                      step={type === "number" ? "0.01" : undefined}
                      min={type === "number" ? "0.01" : undefined}
                      required
                      value={editForm[field] ?? ""}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          [field]: e.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-[#d6cfb8] px-3.5 py-2.5 text-sm outline-none focus:border-[#315d3d]"
                    />
                  </div>
                ))}
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#203d2e]">
                  Description
                </label>
                <textarea
                  rows="3"
                  value={editForm.description ?? ""}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-[#d6cfb8] px-3.5 py-2.5 text-sm outline-none focus:border-[#315d3d]"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingDryer(null)}
                  className="flex-1 rounded-xl border border-[#e5dfcf] py-2.5 text-sm font-semibold text-[#233d2e] hover:bg-[#f5f2e8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-2.5 text-sm font-bold text-white hover:bg-[#244a30] disabled:opacity-50"
                >
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Dryer Confirmation */}
      {confirmDeleteDryer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center gap-3 text-red-600">
              <div className="rounded-full bg-red-100 p-2.5">
                <AlertTriangle size={22} />
              </div>
              <h3 className="text-xl font-bold text-[#203d2e]">Delete Dryer</h3>
            </div>
            <p className="mt-4 text-sm text-gray-600">
              Are you sure you want to delete{" "}
              <span className="font-bold text-[#203d2e]">
                {confirmDeleteDryer.dryer_name}
              </span>
              ?
            </p>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                disabled={deletingDryer}
                onClick={() => setConfirmDeleteDryer(null)}
                className="flex-1 rounded-xl border border-[#e5dfcf] py-2.5 text-sm font-semibold text-[#233d2e] hover:bg-[#f5f2e8]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingDryer}
                onClick={handleDeleteDryer}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deletingDryer ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
