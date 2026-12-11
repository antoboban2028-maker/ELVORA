import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Gavel,
  Loader2,
  Leaf,
  MapPin,
  Award,
  Package,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  Trophy,
  CreditCard,
} from "lucide-react";
import Navbar from "./Navbar";
import LotAuctionModal from "./LotAuctionModal";
import CountdownTimer from "./CountdownTimer";
import {
  apiFetch,
  clearAuthTokens,
  extractErrorMessage,
  parseJsonSafe,
  resolveMediaUrl,
} from "./api";

export default function MyBids() {
  const [user, setUser] = useState(null);
  const [bids, setBids] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedModal, setSelectedModal] = useState(null);
  const navigate = useNavigate();

  const fetchMyBids = useCallback(async () => {
    try {
      const [profileRes, bidsRes] = await Promise.all([
        apiFetch("/api/accounts/profile/"),
        apiFetch("/api/lots/my-bids/"),
      ]);

      if (profileRes.status === 401 || bidsRes.status === 401) {
        clearAuthTokens();
        navigate("/login");
        return;
      }

      if (profileRes.ok) {
        const profile = await profileRes.json();
        setUser(profile);
        if (profile.role === "admin") {
          navigate("/admin-dashboard");
          return;
        }
        if (profile.role === "farmer") {
          navigate("/dashboard");
          return;
        }
      }

      const data = await parseJsonSafe(bidsRes);
      if (!bidsRes.ok) {
        throw new Error(extractErrorMessage(data, "Unable to load your auction bids."));
      }

      setBids(Array.isArray(data) ? data : []);
      setError("");
    } catch (err) {
      setError(err.message || "Unable to connect to server.");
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
      await fetchMyBids();
    })();
  }, [fetchMyBids, navigate]);

  // Unique active lot status summary + won auctions
  const activeLotMap = new Map();
  const wonLotIds = new Set();
  bids.forEach((b) => {
    if (b.lot_status === "sold" && b.bid_status === "won") {
      wonLotIds.add(b.lot);
    } else if (b.lot_status === "approved") {
      if (!activeLotMap.has(b.lot)) {
        activeLotMap.set(b.lot, b.user_is_leading);
      } else if (b.user_is_leading) {
        activeLotMap.set(b.lot, true);
      }
    }
  });
  const leadingLotsCount = Array.from(activeLotMap.values()).filter(Boolean).length;
  const outbidLotsCount = Array.from(activeLotMap.values()).filter((v) => !v).length;

  const filteredBids = bids.filter((bid) => {
    if (statusFilter === "all") return true;
    return bid.bid_status === statusFilter;
  });

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role={user?.role || "buyer"} />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link
              to="/dashboard"
              className="mb-2 inline-flex items-center gap-2 text-sm font-semibold text-[#315d3d] hover:underline"
            >
              <ArrowLeft size={17} /> Back to Dashboard
            </Link>
            <h1 className="text-2xl font-bold text-[#203d2e] sm:text-3xl">
              My Auction Bids
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Track active bids, auction countdowns, won lots, and completed auction outcomes.
            </p>
          </div>

          <Link
            to="/browse-lots"
            className="inline-flex items-center gap-2 rounded-xl bg-[#315d3d] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#244a30]"
          >
            <Gavel size={16} /> Browse Approved Lots
          </Link>
        </div>

        {/* Summary Stats */}
        <section className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-sm font-medium">Total Bids Placed</span>
              <Gavel size={20} className="text-[#a47b32]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[#203d2e]">{bids.length}</p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-sm font-medium">Leading Active</span>
              <TrendingUp size={20} className="text-[#315d3d]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[#315d3d]">
              {leadingLotsCount}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-sm font-medium">Outbid Active</span>
              <AlertCircle size={20} className="text-amber-600" />
            </div>
            <p className="mt-2 text-3xl font-bold text-amber-700">
              {outbidLotsCount}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-sm font-medium">Auctions Won</span>
              <Trophy size={20} className="text-[#a47b32]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[#315d3d]">
              {wonLotIds.size}
            </p>
          </div>
        </section>

        {/* Filter Tabs */}
        <div className="mb-6 flex flex-wrap gap-2">
          {[
            ["all", "All Bids"],
            ["won", "Won"],
            ["leading", "Leading"],
            ["outbid", "Outbid"],
            ["lost", "Unsuccessful"],
            ["superseded", "Earlier Bids"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                statusFilter === key
                  ? "bg-[#315d3d] text-white"
                  : "border border-[#e5dfcf] bg-white text-[#233d2e] hover:bg-[#eae6d8]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-[#315d3d]">
            <Loader2 className="h-8 w-8 animate-spin" />
            <p className="text-sm font-semibold">Loading your auction bids...</p>
          </div>
        ) : filteredBids.length === 0 ? (
          <div className="rounded-3xl border border-[#e5dfcf] bg-white p-12 text-center shadow-sm">
            <Gavel size={42} className="mx-auto mb-3 text-[#315d3d]/60" />
            <h2 className="text-lg font-bold text-[#203d2e]">
              {statusFilter === "all"
                ? "No auction bids placed yet"
                : "No bids match this filter"}
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Explore approved cardamom lots to place your first competitive bid.
            </p>
            <Link
              to="/browse-lots"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#315d3d] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#244a30]"
            >
              Browse Approved Lots
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredBids.map((bid) => {
              const imgSrc = resolveMediaUrl(bid.lot_image);
              const isWon = bid.bid_status === "won";
              const isLost = bid.bid_status === "lost";
              const isLeading = bid.bid_status === "leading";
              const isOutbid = bid.bid_status === "outbid";

              return (
                <div
                  key={bid.id}
                  className="flex flex-col justify-between gap-5 rounded-3xl border border-[#e5dfcf] bg-white p-5 shadow-sm md:flex-row md:items-center"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                    <div className="h-24 w-full shrink-0 overflow-hidden rounded-2xl bg-[#eae6d8] sm:w-32">
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={bid.lot_name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[#315d3d]/50">
                          <Leaf size={28} />
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-bold text-[#203d2e]">
                          {bid.lot_name}
                        </h2>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            isWon
                              ? "bg-emerald-100 text-emerald-900"
                              : isLeading
                              ? "bg-green-100 text-green-800"
                              : isOutbid
                              ? "bg-amber-100 text-amber-800"
                              : isLost
                              ? "bg-red-100 text-red-700"
                              : "bg-gray-100 text-gray-700"
                          }`}
                        >
                          {isWon ? (
                            <>
                              <Trophy size={12} /> Won
                            </>
                          ) : isLeading ? (
                            <>
                              <CheckCircle2 size={12} /> Leading
                            </>
                          ) : isOutbid ? (
                            <>
                              <AlertCircle size={12} /> Outbid
                            </>
                          ) : isLost ? (
                            "Unsuccessful"
                          ) : (
                            "Earlier Bid"
                          )}
                        </span>

                        {isWon && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#dfbd70] px-2.5 py-0.5 text-xs font-bold text-[#203d2e]">
                            <CreditCard size={11} />{" "}
                            {bid.lot_payment_status_display || "Pending Payment"}
                          </span>
                        )}
                      </div>

                      <p className="mt-1 text-xs text-gray-500">
                        Farmer: {bid.farmer_username} • Lot status:{" "}
                        <span className="font-semibold capitalize">
                          {bid.lot_status}
                        </span>
                      </p>

                      {bid.lot_status === "approved" && bid.lot_auction_end_time && (
                        <div className="mt-2">
                          <CountdownTimer
                            endTime={bid.lot_auction_end_time}
                            onExpire={fetchMyBids}
                            compact
                          />
                        </div>
                      )}

                      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
                        <span className="flex items-center gap-1">
                          <Package size={13} className="text-[#315d3d]" />
                          {bid.lot_quantity} kg
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin size={13} className="text-[#315d3d]" />
                          {bid.lot_location || "Unspecified"}
                        </span>
                        <span className="flex items-center gap-1">
                          <Award size={13} className="text-[#a47b32]" />
                          {bid.lot_grade || "Ungraded"}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock size={13} className="text-gray-400" />
                          {new Date(bid.created_at).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#e5dfcf] pt-4 md:border-t-0 md:pt-0">
                    <div className="flex gap-5 text-sm">
                      <div>
                        <p className="text-xs text-gray-500">Your Bid</p>
                        <p className="font-bold text-[#203d2e]">₹{bid.amount}/kg</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">
                          {bid.lot_status === "sold" ? "Final Bid" : "Highest Bid"}
                        </p>
                        <p className="font-bold text-[#315d3d]">
                          ₹{bid.highest_bid}/kg
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setSelectedModal({
                          lotId: bid.lot,
                          focusBid: isOutbid && bid.lot_status === "approved",
                        })
                      }
                      className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                        isOutbid && bid.lot_status === "approved"
                          ? "bg-[#315d3d] text-white hover:bg-[#244a30]"
                          : "border border-[#315d3d] bg-white text-[#315d3d] hover:bg-[#e9f0e7]"
                      }`}
                    >
                      <Gavel size={14} />
                      View Auction
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {selectedModal && (
        <LotAuctionModal
          lotId={selectedModal.lotId}
          currentUser={user}
          focusBid={selectedModal.focusBid}
          onClose={() => setSelectedModal(null)}
          onBidPlaced={fetchMyBids}
        />
      )}
    </div>
  );
}
