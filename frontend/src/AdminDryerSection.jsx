import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle,
  Clock,
  Eye,
  Flame,
  Loader2,
  MapPin,
  Package,
  Pencil,
  Phone,
  Search,
  Trash2,
  User,
  X,
  XCircle,
} from "lucide-react";
import { DryerStatusBadge } from "./DryerSubNav";
import {
  apiFetch,
  extractErrorMessage,
  parseJsonSafe,
  resolveMediaUrl,
} from "./api";

export default function AdminDryerSection({
  dryers = [],
  onRefresh,
  onFeedback,
}) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [processingId, setProcessingId] = useState(null);

  const [detailDryer, setDetailDryer] = useState(null);
  const [rejectModalDryer, setRejectModalDryer] = useState(null);
  const [rejectRemarks, setRejectRemarks] = useState("");

  const [editModalDryer, setEditModalDryer] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteModalDryer, setDeleteModalDryer] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const pendingCount = dryers.filter((d) => d.status === "pending").length;
  const approvedCount = dryers.filter((d) => d.status === "approved").length;
  const rejectedCount = dryers.filter((d) => d.status === "rejected").length;

  const filteredDryers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dryers.filter((d) => {
      if (statusFilter !== "all" && d.status !== statusFilter) return false;
      if (q) {
        const match =
          d.dryer_name?.toLowerCase().includes(q) ||
          d.owner_name?.toLowerCase().includes(q) ||
          d.owner_username?.toLowerCase().includes(q) ||
          d.location?.toLowerCase().includes(q) ||
          d.dryer_type?.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [dryers, statusFilter, search]);

  const handleDryerAction = async (dryerId, action, remarks = "") => {
    setProcessingId(dryerId);
    if (onFeedback) onFeedback(null);
    try {
      const response = await apiFetch(`/api/dryers/admin/${dryerId}/${action}/`, {
        method: "POST",
        body: JSON.stringify({ admin_remarks: remarks }),
      });
      const data = await parseJsonSafe(response);
      if (!response.ok) {
        throw new Error(extractErrorMessage(data, "Dryer action failed."));
      }
      setRejectModalDryer(null);
      setRejectRemarks("");
      if (onFeedback) onFeedback({ type: "success", text: data.message });
      if (onRefresh) await onRefresh();
    } catch (err) {
      if (onFeedback) onFeedback({ type: "error", text: err.message });
    } finally {
      setProcessingId(null);
    }
  };

  const openEditRecord = (dryer) => {
    setEditForm({
      dryer_name: dryer.dryer_name || "",
      owner_name: dryer.owner_name || "",
      contact_number: dryer.contact_number || "",
      location: dryer.location || "",
      dryer_type: dryer.dryer_type || "",
      max_capacity_kg: dryer.max_capacity_kg || "",
      operating_hours: dryer.operating_hours || "",
      charge_per_kg: dryer.charge_per_kg || "",
      status: dryer.status || "pending",
      is_active: dryer.is_active !== false,
      admin_remarks: dryer.admin_remarks || "",
      description: dryer.description || "",
    });
    setEditModalDryer(dryer);
  };

  const handleSaveRecord = async (e) => {
    e.preventDefault();
    if (!editModalDryer) return;
    setSavingEdit(true);
    if (onFeedback) onFeedback(null);
    try {
      const response = await apiFetch(`/api/dryers/admin/${editModalDryer.id}/`, {
        method: "PATCH",
        body: JSON.stringify(editForm),
      });
      const data = await parseJsonSafe(response);
      if (!response.ok) {
        throw new Error(extractErrorMessage(data, "Failed to update dryer record."));
      }
      setEditModalDryer(null);
      if (onFeedback) onFeedback({ type: "success", text: data.message });
      if (onRefresh) await onRefresh();
    } catch (err) {
      if (onFeedback) onFeedback({ type: "error", text: err.message });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteRecord = async () => {
    if (!deleteModalDryer) return;
    setDeleting(true);
    if (onFeedback) onFeedback(null);
    try {
      const response = await apiFetch(`/api/dryers/admin/${deleteModalDryer.id}/`, {
        method: "DELETE",
      });
      const data = await parseJsonSafe(response);
      if (!response.ok) {
        throw new Error(extractErrorMessage(data, "Failed to delete dryer record."));
      }
      setDeleteModalDryer(null);
      if (onFeedback) onFeedback({ type: "success", text: data.message });
      if (onRefresh) await onRefresh();
    } catch (err) {
      if (onFeedback) onFeedback({ type: "error", text: err.message });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section id="dryer-management" className="mt-12">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#203d2e]">
            Dryer Management
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            Review registered farmer dryers, approve or reject listings, and manage dryer records.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {["all", "pending", "approved", "rejected"].map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold capitalize transition ${
                statusFilter === key
                  ? "bg-[#315d3d] text-white"
                  : "border border-[#e5dfcf] bg-white text-[#233d2e] hover:bg-[#eae6d8]"
              }`}
            >
              {key}
            </button>
          ))}
        </div>
      </div>

      {/* Dryer Summary Cards */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-gray-500">
            <span className="text-sm font-medium">Total Dryers</span>
            <Flame size={20} className="text-[#315d3d]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#203d2e]">{dryers.length}</p>
        </div>
        <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-gray-500">
            <span className="text-sm font-medium">Pending Approval</span>
            <Clock size={20} className="text-yellow-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-yellow-700">{pendingCount}</p>
        </div>
        <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-gray-500">
            <span className="text-sm font-medium">Approved Dryers</span>
            <CheckCircle size={20} className="text-[#315d3d]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#315d3d]">{approvedCount}</p>
        </div>
        <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-gray-500">
            <span className="text-sm font-medium">Rejected Dryers</span>
            <XCircle size={20} className="text-red-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-red-700">{rejectedCount}</p>
        </div>
      </div>

      {/* Search Bar */}
      <div className="mb-5 relative">
        <Search
          size={16}
          className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"
        />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search registered dryers by name, owner, farmer username, location, or type..."
          className="w-full rounded-2xl border border-[#e5dfcf] bg-white py-3 pl-11 pr-4 text-sm shadow-sm outline-none focus:border-[#315d3d]"
        />
      </div>

      {filteredDryers.length === 0 ? (
        <div className="rounded-2xl border border-[#e5dfcf] bg-white p-10 text-center text-gray-500">
          No registered dryers match the selected filter.
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {filteredDryers.map((dryer) => {
            const imgSrc = resolveMediaUrl(dryer.image);
            return (
              <div
                key={`admin-dryer-${dryer.id}`}
                className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[#e5dfcf] bg-white shadow-sm"
              >
                <div>
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={dryer.dryer_name}
                      className="h-48 w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-32 items-center justify-center bg-[#eae6d8] text-[#315d3d]/50">
                      <Flame size={34} />
                    </div>
                  )}

                  <div className="p-6">
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-xl font-bold text-[#203d2e]">
                          {dryer.dryer_name}
                        </h3>
                        <p className="text-xs font-medium text-gray-500">
                          Farmer: {dryer.owner_username} • Owner: {dryer.owner_name}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <DryerStatusBadge
                          status={dryer.status}
                          label={dryer.status_display}
                        />
                        {!dryer.is_active && (
                          <span className="rounded-full bg-gray-200 px-2 py-0.5 text-[10px] font-bold text-gray-700">
                            Inactive
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-sm text-gray-600">
                      <p className="flex items-center gap-1">
                        <MapPin size={14} className="text-[#315d3d]" />
                        {dryer.location}
                      </p>
                      <p className="flex items-center gap-1">
                        <Flame size={14} className="text-[#315d3d]" />
                        {dryer.dryer_type}
                      </p>
                      <p className="flex items-center gap-1">
                        <Package size={14} className="text-[#315d3d]" />
                        {dryer.max_capacity_kg} kg
                      </p>
                      <p>
                        Charge:{" "}
                        <span className="font-bold text-[#315d3d]">
                          ₹{dryer.charge_per_kg}/kg
                        </span>
                      </p>
                      <p className="col-span-2 flex items-center gap-1">
                        <Phone size={14} className="text-[#315d3d]" />
                        {dryer.contact_number} • Hours: {dryer.operating_hours}
                      </p>
                    </div>

                    <p className="mt-3 line-clamp-2 text-sm text-gray-600">
                      {dryer.description || "No description provided."}
                    </p>

                    {dryer.admin_remarks && (
                      <p className="mt-2 rounded-xl bg-[#faf8f2] px-3 py-2 text-xs text-gray-700">
                        <span className="font-bold">Admin Note: </span>
                        {dryer.admin_remarks}
                      </p>
                    )}

                    <div className="mt-3 rounded-xl bg-[#e9f0e7] px-3 py-2 text-xs font-semibold text-[#315d3d]">
                      Total Bookings: {dryer.booking_count || 0} (Pending:{" "}
                      {dryer.pending_booking_count || 0})
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-[#e5dfcf] bg-[#faf8f2] p-4">
                  <button
                    type="button"
                    onClick={() => setDetailDryer(dryer)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-[#315d3d] bg-white px-3 py-2 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                  >
                    <Eye size={14} /> Details
                  </button>

                  {dryer.status !== "approved" && (
                    <button
                      type="button"
                      disabled={processingId === dryer.id}
                      onClick={() => handleDryerAction(dryer.id, "approve")}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#315d3d] px-3 py-2 text-xs font-bold text-white hover:bg-[#244a30] disabled:opacity-50"
                    >
                      <CheckCircle size={14} /> Approve
                    </button>
                  )}

                  {dryer.status !== "rejected" && (
                    <button
                      type="button"
                      disabled={processingId === dryer.id}
                      onClick={() => {
                        setRejectRemarks(dryer.admin_remarks || "");
                        setRejectModalDryer(dryer);
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      <XCircle size={14} /> Reject
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openEditRecord(dryer)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-[#d6cfb8] bg-white px-3 py-2 text-xs font-bold text-[#203d2e] hover:bg-[#f5f2e8]"
                  >
                    <Pencil size={14} /> Manage
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteModalDryer(dryer)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Complete Dryer Details Modal */}
      {detailDryer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-2 border-b border-[#e5dfcf] pb-3">
              <div>
                <h3 className="text-xl font-bold text-[#203d2e]">
                  {detailDryer.dryer_name}
                </h3>
                <p className="text-xs text-gray-500">
                  Registered ID #{detailDryer.id} • Submitted{" "}
                  {new Date(detailDryer.created_at).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailDryer(null)}
                className="rounded-xl p-1.5 text-gray-500 hover:bg-[#f5f2e8]"
              >
                <X size={18} />
              </button>
            </div>

            {resolveMediaUrl(detailDryer.image) && (
              <img
                src={resolveMediaUrl(detailDryer.image)}
                alt={detailDryer.dryer_name}
                className="mb-4 h-56 w-full rounded-2xl object-cover"
              />
            )}

            <div className="grid gap-3 rounded-2xl bg-[#faf8f2] p-4 text-sm sm:grid-cols-2">
              <p className="flex items-center gap-1.5">
                <User size={14} className="text-[#315d3d]" />
                <span>
                  Farmer Account:{" "}
                  <strong className="text-[#203d2e]">
                    {detailDryer.owner_username}
                  </strong>
                </span>
              </p>
              <p className="truncate">
                Owner Email:{" "}
                <strong className="text-[#203d2e]">
                  {detailDryer.owner_email || "—"}
                </strong>
              </p>
              <p>
                Owner Name:{" "}
                <strong className="text-[#203d2e]">
                  {detailDryer.owner_name}
                </strong>
              </p>
              <p>
                Contact:{" "}
                <strong className="text-[#315d3d]">
                  {detailDryer.contact_number}
                </strong>
              </p>
              <p>
                Location:{" "}
                <strong className="text-[#203d2e]">
                  {detailDryer.location}
                </strong>
              </p>
              <p>
                Dryer Type:{" "}
                <strong className="text-[#203d2e]">
                  {detailDryer.dryer_type}
                </strong>
              </p>
              <p>
                Max Capacity:{" "}
                <strong className="text-[#203d2e]">
                  {detailDryer.max_capacity_kg} kg
                </strong>
              </p>
              <p>
                Charge per kg:{" "}
                <strong className="text-[#315d3d]">
                  ₹{detailDryer.charge_per_kg}/kg
                </strong>
              </p>
              <p>
                Operating Hours:{" "}
                <strong className="text-[#203d2e]">
                  {detailDryer.operating_hours}
                </strong>
              </p>
              <p>
                Listing Status:{" "}
                <DryerStatusBadge
                  status={detailDryer.status}
                  label={detailDryer.status_display}
                />{" "}
                ({detailDryer.is_active ? "Active" : "Inactive"})
              </p>
            </div>

            <div className="mt-4">
              <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
                Description
              </p>
              <p className="mt-1 text-sm leading-relaxed text-gray-700">
                {detailDryer.description || "No description provided."}
              </p>
            </div>

            {detailDryer.admin_remarks && (
              <div className="mt-4 rounded-xl bg-[#fff9eb] p-3 text-xs text-[#6b4f18] border border-[#dfbd70]">
                <span className="font-bold">Admin Remarks: </span>
                {detailDryer.admin_remarks}
              </div>
            )}

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setDetailDryer(null)}
                className="flex-1 rounded-xl border border-[#e5dfcf] py-2.5 text-sm font-semibold text-[#233d2e] hover:bg-[#f5f2e8]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = detailDryer;
                  setDetailDryer(null);
                  openEditRecord(target);
                }}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-2.5 text-sm font-bold text-white hover:bg-[#244a30]"
              >
                <Pencil size={15} /> Manage Record
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Dryer Modal */}
      {rejectModalDryer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <h3 className="text-xl font-bold text-[#203d2e]">
              Reject Dryer Registration
            </h3>
            <p className="mt-2 text-sm text-gray-600">
              Provide optional feedback for{" "}
              <span className="font-bold text-[#203d2e]">
                {rejectModalDryer.dryer_name}
              </span>
              .
            </p>
            <textarea
              rows="3"
              value={rejectRemarks}
              onChange={(e) => setRejectRemarks(e.target.value)}
              placeholder="Reason for rejection or requested updates..."
              className="mt-4 w-full rounded-xl border border-[#d6cfb8] px-3.5 py-2.5 text-sm outline-none focus:border-[#315d3d]"
            />
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setRejectModalDryer(null)}
                className="flex-1 rounded-xl border border-[#e5dfcf] py-2.5 text-sm font-semibold text-[#233d2e] hover:bg-[#f5f2e8]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={processingId === rejectModalDryer.id}
                onClick={() =>
                  handleDryerAction(
                    rejectModalDryer.id,
                    "reject",
                    rejectRemarks
                  )
                }
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                <XCircle size={16} />
                {processingId === rejectModalDryer.id
                  ? "Rejecting..."
                  : "Confirm Reject"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manage / Edit Dryer Record Modal */}
      {editModalDryer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#e5dfcf] pb-3">
              <h3 className="text-xl font-bold text-[#203d2e]">
                Manage Registered Dryer Record
              </h3>
              <button
                type="button"
                onClick={() => setEditModalDryer(null)}
                className="rounded-xl p-1.5 text-gray-500 hover:bg-[#f5f2e8]"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveRecord} className="space-y-4">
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

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#203d2e]">
                    Approval Status
                  </label>
                  <select
                    value={editForm.status || "pending"}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        status: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-[#d6cfb8] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#315d3d]"
                  >
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>

                <div className="flex items-end pb-2">
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-[#203d2e]">
                    <input
                      type="checkbox"
                      checked={Boolean(editForm.is_active)}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          is_active: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-[#315d3d]"
                    />
                    Dryer Active for Bookings
                  </label>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#203d2e]">
                  Description
                </label>
                <textarea
                  rows="2"
                  value={editForm.description ?? ""}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-[#d6cfb8] px-3.5 py-2 text-sm outline-none focus:border-[#315d3d]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#203d2e]">
                  Admin Remarks
                </label>
                <textarea
                  rows="2"
                  value={editForm.admin_remarks ?? ""}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      admin_remarks: e.target.value,
                    }))
                  }
                  placeholder="Optional moderation note..."
                  className="w-full rounded-xl border border-[#d6cfb8] px-3.5 py-2 text-sm outline-none focus:border-[#315d3d]"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditModalDryer(null)}
                  className="flex-1 rounded-xl border border-[#e5dfcf] py-2.5 text-sm font-semibold text-[#233d2e] hover:bg-[#f5f2e8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-2.5 text-sm font-bold text-white hover:bg-[#244a30] disabled:opacity-50"
                >
                  {savingEdit ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      Saving...
                    </>
                  ) : (
                    "Save Dryer Record"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Dryer Record Modal */}
      {deleteModalDryer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center gap-3 text-red-600">
              <div className="rounded-full bg-red-100 p-2.5">
                <AlertTriangle size={22} />
              </div>
              <h3 className="text-xl font-bold text-[#203d2e]">
                Delete Dryer Record
              </h3>
            </div>
            <p className="mt-4 text-sm text-gray-600">
              Permanently remove{" "}
              <span className="font-bold text-[#203d2e]">
                {deleteModalDryer.dryer_name}
              </span>{" "}
              and all associated booking history?
            </p>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteModalDryer(null)}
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
                {deleting ? "Deleting..." : "Delete Record"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
