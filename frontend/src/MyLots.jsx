import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Leaf,
  Loader2,
  Pencil,
  Trash2,
  Gavel,
  MapPin,
  Award,
  Plus,
  AlertTriangle,
  Trophy,
  CreditCard,
} from "lucide-react";
import Navbar from "./Navbar";
import EditLotModal from "./EditLotModal";
import LotAuctionModal from "./LotAuctionModal";
import CountdownTimer from "./CountdownTimer";
import {
  apiFetch,
  clearAuthTokens,
  extractErrorMessage,
  parseJsonSafe,
  resolveMediaUrl,
} from "./api";

export default function MyLots() {
  const [user, setUser] = useState(null);
  const [lots, setLots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [editingLot, setEditingLot] = useState(null);
  const [confirmDeleteLot, setConfirmDeleteLot] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [inspectLotId, setInspectLotId] = useState(null);
  const navigate = useNavigate();

  const fetchData = useCallback(async () => {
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

      const lotsRes = await apiFetch("/api/lots/my-lots/");
      const lotsData = await parseJsonSafe(lotsRes);
      if (!lotsRes.ok) {
        throw new Error(extractErrorMessage(lotsData, "Unable to load your lots."));
      }
      setLots(Array.isArray(lotsData) ? lotsData : []);
      setError("");
    } catch (err) {
      setError(err.message || "Server connection failed.");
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
      await fetchData();
    })();
  }, [fetchData, navigate]);

  const handleDeleteLot = async () => {
    if (!confirmDeleteLot) return;
    setDeleting(true);
    setFeedback(null);

    try {
      const res = await apiFetch(`/api/lots/${confirmDeleteLot.id}/`, {
        method: "DELETE",
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(extractErrorMessage(data, "Unable to delete lot."));
      }
      setConfirmDeleteLot(null);
      setFeedback({
        type: "success",
        text: data.message || "Lot deleted successfully.",
      });
      await fetchData();
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role={user?.role || "farmer"} />

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              to="/dashboard"
              className="mb-2 inline-flex items-center gap-2 text-sm font-semibold text-[#315d3d] hover:underline"
            >
              <ArrowLeft size={17} /> Back to Dashboard
            </Link>
            <h1 className="text-2xl font-bold text-[#203d2e] sm:text-3xl">
              My Cardamom Lots
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Manage pending lots, check approval status, and view received buyer bids.
            </p>
          </div>

          <Link
            to="/add-lot"
            className="inline-flex items-center gap-2 rounded-xl bg-[#315d3d] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#244a30]"
          >
            <Plus size={17} /> Add New Lot
          </Link>
        </div>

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

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-[#315d3d]">
            <Loader2 className="h-8 w-8 animate-spin" />
            <p className="text-sm font-semibold">Loading your cardamom lots...</p>
          </div>
        ) : lots.length === 0 ? (
          <div className="rounded-3xl border border-[#e5dfcf] bg-white p-12 text-center shadow-sm">
            <Leaf size={42} className="mx-auto mb-3 text-[#315d3d]" />
            <h2 className="text-lg font-bold text-[#203d2e]">
              No cardamom lots submitted yet
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Add your first harvest lot to start receiving admin verification and buyer bids.
            </p>
            <Link
              to="/add-lot"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#315d3d] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#244a30]"
            >
              <Plus size={16} /> Submit Cardamom Lot
            </Link>
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {lots.map((lot) => {
              const imgSrc = resolveMediaUrl(lot.image);
              const isPending = lot.status === "pending";
              return (
                <div
                  key={lot.id}
                  className="flex flex-col justify-between overflow-hidden rounded-3xl border border-[#e5dfcf] bg-white shadow-sm"
                >
                  <div>
                    {imgSrc ? (
                      <img
                        src={imgSrc}
                        alt={lot.lot_name}
                        className="h-52 w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-40 items-center justify-center bg-[#eae6d8] text-[#315d3d]/50">
                        <Leaf size={36} />
                      </div>
                    )}

                    <div className="p-6">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-xl font-bold text-[#203d2e]">
                          {lot.lot_name}
                        </h2>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${
                            lot.status === "approved"
                              ? "bg-green-100 text-green-800"
                              : lot.status === "sold"
                              ? "bg-emerald-100 text-emerald-900"
                              : lot.status === "unsold"
                              ? "bg-gray-200 text-gray-700"
                              : lot.status === "rejected"
                              ? "bg-red-100 text-red-700"
                              : "bg-yellow-100 text-yellow-800"
                          }`}
                        >
                          {lot.status === "unsold" ? "Closed (No Bids)" : lot.status}
                        </span>
                      </div>

                      {lot.status === "approved" && lot.auction_end_time && (
                        <div className="mt-2.5">
                          <CountdownTimer
                            endTime={lot.auction_end_time}
                            onExpire={fetchData}
                            compact
                          />
                        </div>
                      )}

                      <div className="mt-4 grid grid-cols-2 gap-2 text-sm text-gray-600">
                        <p>
                          Quantity:{" "}
                          <span className="font-semibold text-[#203d2e]">
                            {lot.quantity} kg
                          </span>
                        </p>
                        <p>
                          Expected:{" "}
                          <span className="font-semibold text-[#203d2e]">
                            ₹{lot.price_per_kg}/kg
                          </span>
                        </p>
                        <p>Harvest: {lot.harvest_date}</p>
                        <p>Moisture: {lot.moisture}%</p>
                        {lot.location && (
                          <p className="col-span-2 flex items-center gap-1">
                            <MapPin size={14} className="text-[#315d3d]" />
                            {lot.location}
                          </p>
                        )}
                        {lot.grade && (
                          <p className="col-span-2 flex items-center gap-1">
                            <Award size={14} className="text-[#a47b32]" />
                            {lot.grade}
                          </p>
                        )}
                      </div>

                      {lot.status === "sold" ? (
                        <div className="mt-4 rounded-2xl border border-emerald-200 bg-[#e9f0e7] p-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[#203d2e]">
                            <span className="flex items-center gap-1.5">
                              <Trophy size={14} className="text-[#a47b32]" />
                              Winner: {lot.winner_username}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#dfbd70] px-2.5 py-0.5 text-[11px] text-[#203d2e]">
                              <CreditCard size={11} />
                              {lot.payment_status_display || "Pending Payment"}
                            </span>
                          </div>
                          <p className="mt-1 font-semibold text-[#315d3d]">
                            Final Bid: ₹{lot.winning_bid}/kg • Total: ₹
                            {Number(
                              lot.total_winning_amount ||
                                Number(lot.winning_bid) * Number(lot.quantity)
                            ).toLocaleString("en-IN")}
                          </p>
                        </div>
                      ) : lot.status === "unsold" ? (
                        <div className="mt-4 rounded-2xl bg-gray-100 p-3 text-xs text-gray-600">
                          Auction ended without any bids.
                        </div>
                      ) : (
                        <div className="mt-4 rounded-2xl bg-[#f5f2e8] p-3 text-sm">
                          {lot.bid_count > 0 ? (
                            <div className="flex items-center justify-between font-semibold text-[#315d3d]">
                              <span className="flex items-center gap-1.5">
                                <Gavel size={15} /> {lot.bid_count} bid(s) received
                              </span>
                              <span>Highest: ₹{lot.highest_bid}/kg</span>
                            </div>
                          ) : (
                            <span className="text-xs text-gray-500">
                              No bids received yet
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 border-t border-[#e5dfcf] bg-[#faf8f2] px-6 py-4">
                    <button
                      type="button"
                      onClick={() => setInspectLotId(lot.id)}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#315d3d] bg-white px-3 py-2 text-sm font-semibold text-[#315d3d] hover:bg-[#e9f0e7]"
                    >
                      <Gavel size={15} />
                      View Bids ({lot.bid_count || 0})
                    </button>

                    {isPending && (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditingLot(lot)}
                          className="flex items-center justify-center gap-1.5 rounded-xl bg-[#315d3d] px-4 py-2 text-sm font-semibold text-white hover:bg-[#244a30]"
                        >
                          <Pencil size={15} /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteLot(lot)}
                          className="flex items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
                        >
                          <Trash2 size={15} /> Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {editingLot && (
        <EditLotModal
          lot={editingLot}
          onClose={() => setEditingLot(null)}
          onSaved={(msg) => {
            setEditingLot(null);
            setFeedback({ type: "success", text: msg });
            fetchData();
          }}
        />
      )}

      {inspectLotId && (
        <LotAuctionModal
          lotId={inspectLotId}
          initialLot={lots.find((l) => l.id === inspectLotId)}
          currentUser={user}
          onClose={() => setInspectLotId(null)}
        />
      )}

      {confirmDeleteLot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center gap-3 text-red-600">
              <div className="rounded-full bg-red-100 p-2.5">
                <AlertTriangle size={22} />
              </div>
              <h3 className="text-xl font-bold text-[#203d2e]">Delete Pending Lot</h3>
            </div>
            <p className="mt-4 text-sm text-gray-600">
              Are you sure you want to delete{" "}
              <span className="font-bold text-[#203d2e]">
                {confirmDeleteLot.lot_name}
              </span>
              ? This action cannot be undone.
            </p>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteLot(null)}
                className="flex-1 rounded-xl border border-[#e5dfcf] py-2.5 text-sm font-semibold text-[#233d2e] hover:bg-[#f5f2e8]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteLot}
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
