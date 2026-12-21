import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Package,
  RefreshCw,
  CheckCircle,
  XCircle,
  ShieldCheck,
  Users,
  Sprout,
  ShoppingBag,
  Trash2,
  Loader2,
  AlertTriangle,
  MapPin,
  Award,
  Gavel,
  Trophy,
  CreditCard,
  Eye,
  Clock,
  X,
} from "lucide-react";
import Navbar from "./Navbar";
import LotAuctionModal from "./LotAuctionModal";
import CountdownTimer from "./CountdownTimer";
import AdminDryerSection from "./AdminDryerSection";
import {
  apiFetch,
  clearAuthTokens,
  extractErrorMessage,
  parseJsonSafe,
  resolveMediaUrl,
} from "./api";

function getDefaultApproveEndTime(lot) {
  const now = Date.now();
  const defaultDate =
    lot.auction_end_time && new Date(lot.auction_end_time).getTime() > now
      ? new Date(lot.auction_end_time)
      : new Date(now + 3 * 24 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${defaultDate.getFullYear()}-${pad(
    defaultDate.getMonth() + 1
  )}-${pad(defaultDate.getDate())}T${pad(defaultDate.getHours())}:${pad(
    defaultDate.getMinutes()
  )}`;
}

export default function AdminDashboard() {
  const [user, setUser] = useState(null);
  const [lots, setLots] = useState([]);
  const [users, setUsers] = useState([]);
  const [dryers, setDryers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [processingLot, setProcessingLot] = useState(null);
  const [deletingUserId, setDeletingUserId] = useState(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState(null);
  const [lotFilter, setLotFilter] = useState("all");
  const [auctionFilter, setAuctionFilter] = useState("all");
  const [inspectAuctionLot, setInspectAuctionLot] = useState(null);
  const [approveModalLot, setApproveModalLot] = useState(null);
  const [approveEndTime, setApproveEndTime] = useState("");
  const navigate = useNavigate();

  const fetchData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    try {
      const profileResponse = await apiFetch("/api/accounts/profile/");
      if (profileResponse.status === 401) {
        clearAuthTokens();
        navigate("/login");
        return;
      }
      if (!profileResponse.ok) {
        throw new Error("Unable to verify admin account.");
      }

      const profile = await profileResponse.json();
      if (profile.role !== "admin") {
        navigate("/dashboard");
        return;
      }
      setUser(profile);

      const [lotsResponse, usersResponse, dryersResponse] = await Promise.all([
        apiFetch("/api/lots/admin/all/"),
        apiFetch("/api/accounts/admin/users/"),
        apiFetch("/api/dryers/admin/all/"),
      ]);

      if (!lotsResponse.ok) {
        throw new Error("Unable to load cardamom lots.");
      }
      if (!usersResponse.ok) {
        throw new Error("Unable to load registered users.");
      }
      if (!dryersResponse.ok) {
        throw new Error("Unable to load registered dryers.");
      }

      const [lotsData, usersData, dryersData] = await Promise.all([
        lotsResponse.json(),
        usersResponse.json(),
        dryersResponse.json(),
      ]);

      setLots(Array.isArray(lotsData) ? lotsData : []);
      setUsers(Array.isArray(usersData) ? usersData : []);
      setDryers(Array.isArray(dryersData) ? dryersData : []);
      setError("");
    } catch (err) {
      setError(err.message || "Failed to load admin dashboard.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [navigate]);

  useEffect(() => {
    const token = localStorage.getItem("access_token");
    if (!token) {
      navigate("/login");
      return;
    }
    void (async () => {
      await fetchData(false);
    })();
  }, [fetchData, navigate]);

  const openApproveModal = (lot) => {
    setApproveEndTime(getDefaultApproveEndTime(lot));
    setApproveModalLot(lot);
  };

  const handleLotAction = async (lotId, action, customEndTime = null) => {
    setProcessingLot(lotId);
    setFeedback(null);

    try {
      const options = { method: "POST" };
      if (action === "approve" && customEndTime) {
        options.body = JSON.stringify({
          auction_end_time: new Date(customEndTime).toISOString(),
        });
      }
      const response = await apiFetch(`/api/lots/admin/${lotId}/${action}/`, options);
      const data = await parseJsonSafe(response);

      if (!response.ok) {
        throw new Error(extractErrorMessage(data, "Action failed."));
      }

      setApproveModalLot(null);
      setFeedback({ type: "success", text: data.message });
      await fetchData(true);
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setProcessingLot(null);
    }
  };

  const handleCloseAuctionNow = async (lotId) => {
    setProcessingLot(lotId);
    setFeedback(null);

    try {
      const response = await apiFetch(`/api/lots/admin/${lotId}/close-auction/`, {
        method: "POST",
      });
      const data = await parseJsonSafe(response);
      if (!response.ok) {
        throw new Error(extractErrorMessage(data, "Unable to close auction."));
      }
      setFeedback({ type: "success", text: data.message });
      await fetchData(true);
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setProcessingLot(null);
    }
  };

  const handleDeleteUser = async () => {
    if (!confirmDeleteUser) return;
    const target = confirmDeleteUser;
    setDeletingUserId(target.id);
    setFeedback(null);

    try {
      const response = await apiFetch(`/api/accounts/admin/users/${target.id}/delete/`, {
        method: "DELETE",
      });
      const data = await parseJsonSafe(response);

      if (!response.ok) {
        throw new Error(extractErrorMessage(data, "Failed to delete user."));
      }

      setConfirmDeleteUser(null);
      setFeedback({
        type: "success",
        text: data.message || `${target.username} deleted successfully.`,
      });
      await fetchData(true);
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setDeletingUserId(null);
    }
  };

  const farmers = users.filter((u) => u.role === "farmer");
  const buyers = users.filter((u) => u.role === "buyer");
  const totalUsers = farmers.length + buyers.length;

  const pendingCount = lots.filter((lot) => lot.status === "pending").length;
  const approvedCount = lots.filter((lot) => lot.status === "approved").length;
  const soldCount = lots.filter((lot) => lot.status === "sold").length;
  const unsoldCount = lots.filter((lot) => lot.status === "unsold").length;
  const rejectedCount = lots.filter((lot) => lot.status === "rejected").length;

  const filteredLots =
    lotFilter === "all" ? lots : lots.filter((lot) => lot.status === lotFilter);

  const auctionLots = lots.filter((lot) =>
    ["approved", "sold", "unsold"].includes(lot.status)
  );
  const filteredAuctions = auctionLots.filter((lot) => {
    if (auctionFilter === "active") return lot.status === "approved";
    if (auctionFilter === "completed")
      return lot.status === "sold" || lot.status === "unsold";
    if (auctionFilter === "sold") return lot.status === "sold";
    if (auctionFilter === "unsold") return lot.status === "unsold";
    return true;
  });

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f5f2e8] text-[#315d3d]">
        <Loader2 className="h-9 w-9 animate-spin" />
        <p className="font-semibold">Loading Admin Dashboard...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role="admin" />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
        {/* Hero / Header */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-[#203d2e] p-6 text-white shadow-sm sm:p-8">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-[#dfbd70]">
              <ShieldCheck size={18} />
              Administrator Panel
            </div>
            <h1 className="text-2xl font-bold sm:text-3xl">
              Welcome, {user?.username}!
            </h1>
            <p className="mt-1 text-sm text-white/80 sm:text-base">
              Review farmer cardamom lots, monitor auctions, and manage registered farmers and buyers.
            </p>
          </div>

          <button
            onClick={() => fetchData(true)}
            disabled={refreshing}
            className="flex items-center gap-2 rounded-xl bg-[#dfbd70] px-4 py-2.5 text-sm font-bold text-[#203d2e] transition hover:bg-[#ebce8b] disabled:opacity-60"
          >
            <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Refreshing..." : "Refresh Data"}
          </button>
        </div>

        {error && (
          <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {feedback && (
          <div
            className={`mb-6 flex items-center justify-between rounded-2xl border p-4 text-sm font-medium ${feedback.type === "success"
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

        {/* User Stats */}
        <section className="mb-10">
          <h2 className="mb-4 text-xl font-bold text-[#203d2e]">
            Platform Overview
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-500">Total Users</span>
                <div className="rounded-xl bg-[#e9f0e7] p-2.5 text-[#315d3d]">
                  <Users size={22} />
                </div>
              </div>
              <p className="mt-3 text-3xl font-bold text-[#203d2e]">{totalUsers}</p>
              <p className="mt-1 text-xs text-gray-500">Active farmer &amp; buyer accounts</p>
            </div>

            <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-500">Registered Farmers</span>
                <div className="rounded-xl bg-[#e9f0e7] p-2.5 text-[#315d3d]">
                  <Sprout size={22} />
                </div>
              </div>
              <p className="mt-3 text-3xl font-bold text-[#315d3d]">{farmers.length}</p>
              <p className="mt-1 text-xs text-gray-500">Cardamom producers</p>
            </div>

            <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm sm:col-span-2 lg:col-span-1">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-500">Registered Buyers</span>
                <div className="rounded-xl bg-[#eae6d8] p-2.5 text-[#a47b32]">
                  <ShoppingBag size={22} />
                </div>
              </div>
              <p className="mt-3 text-3xl font-bold text-[#a47b32]">{buyers.length}</p>
              <p className="mt-1 text-xs text-gray-500">Auction participants</p>
            </div>
          </div>

          {/* Lot Stats */}
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Total Lots", lots.length, Package, "text-[#203d2e]"],
              ["Pending Approval", pendingCount, RefreshCw, "text-yellow-700"],
              ["Approved Lots", approvedCount, CheckCircle, "text-[#315d3d]"],
              ["Rejected Lots", rejectedCount, XCircle, "text-red-700"],
            ].map(([title, value, Icon, colorClass]) => (
              <div
                key={title}
                className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-gray-500">{title}</span>
                  <Icon className="text-[#315d3d]" size={20} />
                </div>
                <p className={`mt-2 text-2xl font-bold ${colorClass}`}>{value}</p>
              </div>
            ))}
          </div>
        </section>

        {/* User Management: Separate Farmer & Buyer Sections */}
        <section className="mb-12">
          <div className="mb-6">
            <h2 className="text-2xl font-bold text-[#203d2e]">User Management</h2>
            <p className="mt-1 text-sm text-gray-600">
              Manage registered farmers and buyers separately. Deleting an account permanently removes it.
            </p>
          </div>

          {/* Farmer Management */}
          <div className="mb-8 rounded-3xl border border-[#e5dfcf] bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="rounded-xl bg-[#e9f0e7] p-2 text-[#315d3d]">
                  <Sprout size={20} />
                </div>
                <h3 className="text-xl font-bold text-[#203d2e]">
                  Farmer Management ({farmers.length})
                </h3>
              </div>
            </div>

            {farmers.length === 0 ? (
              <div className="rounded-2xl bg-[#f5f2e8] p-6 text-center text-sm text-gray-600">
                No registered farmers found.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {farmers.map((farmer) => (
                  <div
                    key={farmer.id}
                    className="flex flex-col justify-between rounded-2xl border border-[#e5dfcf] bg-[#faf8f2] p-5 transition hover:border-[#315d3d]/40"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-lg font-bold text-[#203d2e]">
                          {farmer.username}
                        </h4>
                        <span className="rounded-full bg-[#e9f0e7] px-3 py-1 text-xs font-bold capitalize text-[#315d3d]">
                          {farmer.role}
                        </span>
                      </div>
                      <div className="mt-3 space-y-1 text-sm text-gray-600">
                        <p className="truncate">Email: {farmer.email || "—"}</p>
                        <p>Phone: {farmer.phone || "—"}</p>
                        <p className="text-xs text-gray-500">
                          Joined:{" "}
                          {farmer.date_joined
                            ? new Date(farmer.date_joined).toLocaleDateString()
                            : "—"}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={deletingUserId === farmer.id}
                      onClick={() => setConfirmDeleteUser(farmer)}
                      className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                    >
                      <Trash2 size={16} />
                      Delete User
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Buyer Management */}
          <div className="rounded-3xl border border-[#e5dfcf] bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="rounded-xl bg-[#eae6d8] p-2 text-[#a47b32]">
                  <ShoppingBag size={20} />
                </div>
                <h3 className="text-xl font-bold text-[#203d2e]">
                  Buyer Management ({buyers.length})
                </h3>
              </div>
            </div>

            {buyers.length === 0 ? (
              <div className="rounded-2xl bg-[#f5f2e8] p-6 text-center text-sm text-gray-600">
                No registered buyers found.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {buyers.map((buyer) => (
                  <div
                    key={buyer.id}
                    className="flex flex-col justify-between rounded-2xl border border-[#e5dfcf] bg-[#faf8f2] p-5 transition hover:border-[#a47b32]/50"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-lg font-bold text-[#203d2e]">
                          {buyer.username}
                        </h4>
                        <span className="rounded-full bg-[#eae6d8] px-3 py-1 text-xs font-bold capitalize text-[#7b5b1e]">
                          {buyer.role}
                        </span>
                      </div>
                      <div className="mt-3 space-y-1 text-sm text-gray-600">
                        <p className="truncate">Email: {buyer.email || "—"}</p>
                        <p>Phone: {buyer.phone || "—"}</p>
                        <p className="text-xs text-gray-500">
                          Joined:{" "}
                          {buyer.date_joined
                            ? new Date(buyer.date_joined).toLocaleDateString()
                            : "—"}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={deletingUserId === buyer.id}
                      onClick={() => setConfirmDeleteUser(buyer)}
                      className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                    >
                      <Trash2 size={16} />
                      Delete User
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Cardamom Lot Management */}
        <section>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-[#203d2e]">
                Cardamom Lot Management
              </h2>
              <p className="mt-1 text-sm text-gray-600">
                Approve or reject farmer lot submissions before they appear in buyer auctions.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {["all", "pending", "approved", "sold", "unsold", "rejected"].map((statusKey) => (
                <button
                  key={statusKey}
                  onClick={() => setLotFilter(statusKey)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold capitalize transition ${lotFilter === statusKey
                    ? "bg-[#315d3d] text-white"
                    : "border border-[#e5dfcf] bg-white text-[#233d2e] hover:bg-[#eae6d8]"
                    }`}
                >
                  {statusKey === "unsold" ? "Closed (No Bids)" : statusKey}
                </button>
              ))}
            </div>
          </div>

          {filteredLots.length === 0 ? (
            <div className="rounded-2xl border border-[#e5dfcf] bg-white p-10 text-center text-gray-500">
              No cardamom lots match the selected filter.
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2">
              {filteredLots.map((lot) => {
                const imgSrc = resolveMediaUrl(lot.image);
                return (
                  <div
                    key={lot.id}
                    className="overflow-hidden rounded-2xl border border-[#e5dfcf] bg-white shadow-sm"
                  >
                    {imgSrc && (
                      <img
                        src={imgSrc}
                        alt={lot.lot_name}
                        className="h-52 w-full object-cover"
                      />
                    )}

                    <div className="p-6">
                      <div className="mb-3 flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-xl font-bold text-[#203d2e]">
                            {lot.lot_name}
                          </h3>
                          <p className="text-xs font-medium text-gray-500">
                            Farmer: {lot.farmer_username || `ID #${lot.farmer}`}
                          </p>
                        </div>

                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${lot.status === "approved"
                            ? "bg-green-100 text-green-700"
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

                      <div className="grid grid-cols-2 gap-2 text-sm text-gray-600">
                        <p>Quantity: <span className="font-semibold text-[#203d2e]">{lot.quantity} kg</span></p>
                        <p>Expected Price: <span className="font-semibold text-[#203d2e]">₹{lot.price_per_kg}/kg</span></p>
                        <p>Harvest Date: {lot.harvest_date}</p>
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
                            Grade: {lot.grade}
                          </p>
                        )}
                      </div>

                      {lot.bid_count > 0 && (
                        <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#e9f0e7] px-3 py-2 text-xs font-semibold text-[#315d3d]">
                          <Gavel size={14} />
                          {lot.bid_count} bid(s) • Highest: ₹{lot.highest_bid}/kg
                        </div>
                      )}

                      <p className="mt-3 text-sm text-gray-600">
                        {lot.description || "No description provided."}
                      </p>

                      {(lot.status === "pending" ||
                        lot.status === "approved" ||
                        lot.status === "rejected") && (
                          <div className="mt-5 flex gap-3">
                            {(lot.status === "pending" || lot.status === "rejected") && (
                              <button
                                disabled={processingLot === lot.id}
                                onClick={() => openApproveModal(lot)}
                                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-2.5 text-sm font-semibold text-white transition hover:bg-[#244a30] disabled:opacity-50"
                              >
                                <CheckCircle size={17} />
                                {processingLot === lot.id ? "Updating..." : "Approve"}
                              </button>
                            )}

                            {lot.status !== "rejected" && (
                              <button
                                disabled={processingLot === lot.id}
                                onClick={() => handleLotAction(lot.id, "reject")}
                                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                              >
                                <XCircle size={17} />
                                {processingLot === lot.id ? "Updating..." : "Reject"}
                              </button>
                            )}
                          </div>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Auction Management Section */}
        <section className="mt-12">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-[#203d2e]">
                Auction Management
              </h2>
              <p className="mt-1 text-sm text-gray-600">
                Monitor active, completed, and sold auctions, inspect winning bidders, or close an active auction early.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                ["all", "All Auctions"],
                ["active", "Active"],
                ["completed", "Completed"],
                ["sold", "Sold"],
                ["unsold", "No Bids"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setAuctionFilter(key)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${auctionFilter === key
                    ? "bg-[#315d3d] text-white"
                    : "border border-[#e5dfcf] bg-white text-[#233d2e] hover:bg-[#eae6d8]"
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Auction Stats */}
          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-gray-500">
                <span className="text-sm font-medium">Active Auctions</span>
                <Clock size={20} className="text-[#315d3d]" />
              </div>
              <p className="mt-2 text-3xl font-bold text-[#315d3d]">
                {approvedCount}
              </p>
            </div>
            <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-gray-500">
                <span className="text-sm font-medium">Sold Auctions</span>
                <Trophy size={20} className="text-[#a47b32]" />
              </div>
              <p className="mt-2 text-3xl font-bold text-[#203d2e]">{soldCount}</p>
            </div>
            <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-gray-500">
                <span className="text-sm font-medium">Completed (No Bids)</span>
                <Gavel size={20} className="text-gray-500" />
              </div>
              <p className="mt-2 text-3xl font-bold text-gray-700">
                {unsoldCount}
              </p>
            </div>
          </div>

          {filteredAuctions.length === 0 ? (
            <div className="rounded-2xl border border-[#e5dfcf] bg-white p-10 text-center text-gray-500">
              No auctions match this filter.
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {filteredAuctions.map((lot) => (
                <div
                  key={`auction-${lot.id}`}
                  className="flex flex-col justify-between rounded-2xl border border-[#e5dfcf] bg-white p-6 shadow-sm"
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-bold text-[#203d2e]">
                          {lot.lot_name}
                        </h3>
                        <p className="text-xs text-gray-500">
                          Farmer: {lot.farmer_username || `#${lot.farmer}`} •{" "}
                          {lot.quantity} kg
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${lot.status === "approved"
                          ? "bg-green-100 text-green-800"
                          : lot.status === "sold"
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-gray-200 text-gray-700"
                          }`}
                      >
                        {lot.status === "approved"
                          ? "Active"
                          : lot.status === "sold"
                            ? "Sold"
                            : "Completed (No Bids)"}
                      </span>
                    </div>

                    {lot.status === "approved" && lot.auction_end_time && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#faf8f2] px-3 py-2">
                        <CountdownTimer
                          endTime={lot.auction_end_time}
                          onExpire={() => fetchData(false)}
                          compact
                        />
                        <span className="text-[11px] text-gray-500">
                          Ends: {new Date(lot.auction_end_time).toLocaleString()}
                        </span>
                      </div>
                    )}

                    <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                      <div className="rounded-xl bg-[#f5f2e8] p-3">
                        <p className="text-xs text-gray-500">
                          {lot.status === "sold" ? "Final Winning Bid" : "Current Highest"}
                        </p>
                        <p className="font-bold text-[#315d3d]">
                          {lot.winning_bid
                            ? `₹${lot.winning_bid}/kg`
                            : lot.highest_bid
                              ? `₹${lot.highest_bid}/kg`
                              : `Opening ₹${lot.price_per_kg}/kg`}
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#f5f2e8] p-3">
                        <p className="text-xs text-gray-500">Bids / Winner</p>
                        <p className="font-semibold text-[#203d2e]">
                          {lot.status === "sold"
                            ? `${lot.winner_username} (${lot.bid_count})`
                            : `${lot.bid_count || 0} bid(s)`}
                        </p>
                      </div>
                    </div>

                    {lot.status === "sold" && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#e9f0e7] px-3 py-2 text-xs">
                        <span className="font-bold text-[#203d2e]">
                          Total: ₹
                          {Number(
                            lot.total_winning_amount ||
                            Number(lot.winning_bid) * Number(lot.quantity)
                          ).toLocaleString("en-IN")}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#dfbd70] px-2.5 py-0.5 font-bold text-[#203d2e]">
                          <CreditCard size={11} />
                          {lot.payment_status_display || "Pending Payment"}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => setInspectAuctionLot(lot)}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#315d3d] bg-white py-2.5 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                    >
                      <Eye size={14} /> View Auction Results
                    </button>
                    {lot.status === "approved" && (
                      <button
                        type="button"
                        disabled={processingLot === lot.id}
                        onClick={() => handleCloseAuctionNow(lot.id)}
                        className="flex items-center justify-center gap-1.5 rounded-xl bg-[#203d2e] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#315d3d] disabled:opacity-50"
                      >
                        <Gavel size={14} />
                        {processingLot === lot.id ? "Closing..." : "Close Now"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Dryer Management Section */}
        <AdminDryerSection
          dryers={dryers}
          onRefresh={() => fetchData(true)}
          onFeedback={setFeedback}
        />
      </main>

      {/* Approve & Set Auction End Time Modal */}
      {approveModalLot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-bold text-[#203d2e]">
                Approve &amp; Schedule Auction
              </h3>
              <button
                type="button"
                onClick={() => setApproveModalLot(null)}
                className="rounded-xl p-1.5 text-gray-500 hover:bg-[#f5f2e8]"
              >
                <X size={18} />
              </button>
            </div>
            <p className="mt-2 text-sm text-gray-600">
              Set the auction closing date and time for{" "}
              <span className="font-bold text-[#203d2e]">
                {approveModalLot.lot_name}
              </span>
              . Buyers can place bids until this deadline.
            </p>

            <div className="mt-4">
              <label className="mb-1.5 block text-sm font-semibold text-[#203d2e]">
                Auction End Date &amp; Time
              </label>
              <input
                type="datetime-local"
                value={approveEndTime}
                onChange={(e) => setApproveEndTime(e.target.value)}
                className="w-full rounded-xl border border-[#d6cfb8] px-4 py-2.5 outline-none focus:border-[#315d3d]"
              />
            </div>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setApproveModalLot(null)}
                className="flex-1 rounded-xl border border-[#e5dfcf] py-2.5 text-sm font-semibold text-[#233d2e] hover:bg-[#f5f2e8]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={processingLot === approveModalLot.id}
                onClick={() =>
                  handleLotAction(approveModalLot.id, "approve", approveEndTime)
                }
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-2.5 text-sm font-bold text-white hover:bg-[#244a30] disabled:opacity-50"
              >
                <CheckCircle size={16} />
                {processingLot === approveModalLot.id
                  ? "Approving..."
                  : "Approve & Start"}
              </button>
            </div>
          </div>
        </div>
      )}

      {inspectAuctionLot && (
        <LotAuctionModal
          lotId={inspectAuctionLot.id}
          initialLot={inspectAuctionLot}
          currentUser={user}
          onClose={() => setInspectAuctionLot(null)}
          onBidPlaced={() => fetchData(false)}
        />
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center gap-3 text-red-600">
              <div className="rounded-full bg-red-100 p-2.5">
                <AlertTriangle size={22} />
              </div>
              <h3 className="text-xl font-bold text-[#203d2e]">
                Confirm Account Deletion
              </h3>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-gray-600">
              Are you sure you want to permanently delete the{" "}
              <span className="font-bold capitalize text-[#203d2e]">
                {confirmDeleteUser.role}
              </span>{" "}
              account{" "}
              <span className="font-bold text-[#203d2e]">
                {confirmDeleteUser.username}
              </span>
              ?
            </p>
            {confirmDeleteUser.role === "farmer" && (
              <p className="mt-2 rounded-xl bg-yellow-50 p-3 text-xs text-yellow-800">
                Warning: Deleting a farmer account will also remove all cardamom lots submitted by this farmer.
              </p>
            )}

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                disabled={deletingUserId !== null}
                onClick={() => setConfirmDeleteUser(null)}
                className="flex-1 rounded-xl border border-[#e5dfcf] bg-white py-2.5 text-sm font-semibold text-[#233d2e] hover:bg-[#f5f2e8]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingUserId !== null}
                onClick={handleDeleteUser}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deletingUserId !== null ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 size={16} />
                    Delete User
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
