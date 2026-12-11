import { useCallback, useEffect, useState } from "react";
import {
  X,
  Gavel,
  MapPin,
  Award,
  Calendar,
  Droplets,
  Package,
  Loader2,
  User,
  Leaf,
  AlertCircle,
  CheckCircle2,
  TrendingUp,
  Trophy,
  CreditCard,
} from "lucide-react";
import CountdownTimer from "./CountdownTimer";
import {
  apiFetch,
  extractErrorMessage,
  parseJsonSafe,
  resolveMediaUrl,
} from "./api";

export default function LotAuctionModal({
  lotId,
  initialLot,
  currentUser,
  onClose,
  onBidPlaced,
  focusBid = false,
}) {
  const [lot, setLot] = useState(initialLot || null);
  const [bids, setBids] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bidAmount, setBidAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [bidSuccess, setBidSuccess] = useState("");
  const [bidError, setBidError] = useState("");
  const [timerExpired, setTimerExpired] = useState(false);

  const reloadLotDetails = useCallback(async () => {
    if (!lotId) return;
    try {
      const res = await apiFetch(`/api/lots/${lotId}/`);
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(extractErrorMessage(data, "Unable to load lot details."));
      }
      setLot(data);
      setBids(Array.isArray(data.bids) ? data.bids : []);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [lotId]);

  useEffect(() => {
    if (!lotId) return;
    let active = true;

    apiFetch(`/api/lots/${lotId}/`)
      .then(async (res) => {
        const data = await parseJsonSafe(res);
        if (!active) return;
        if (!res.ok) {
          throw new Error(extractErrorMessage(data, "Unable to load lot details."));
        }
        setLot(data);
        setBids(Array.isArray(data.bids) ? data.bids : []);
        setError("");
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [lotId]);

  const handleTimerExpire = useCallback(() => {
    setTimerExpired(true);
    void reloadLotDetails();
    if (onBidPlaced) {
      onBidPlaced();
    }
  }, [reloadLotDetails, onBidPlaced]);

  const currentHighest = lot?.winning_bid
    ? Number(lot.winning_bid)
    : lot?.highest_bid
    ? Number(lot.highest_bid)
    : bids.length > 0
    ? Number(bids[0].amount)
    : null;

  const baseMinBid =
    currentHighest !== null
      ? currentHighest + 1
      : lot?.price_per_kg
      ? Number(lot.price_per_kg)
      : 1;

  const minNextBid = baseMinBid.toFixed(2);

  const isAuctionEnded = Boolean(
    timerExpired ||
      lot?.is_auction_ended ||
      lot?.status === "sold" ||
      lot?.status === "unsold"
  );

  const isOwnerFarmer =
    currentUser && lot && Number(currentUser.id) === Number(lot.farmer);
  const isBuyer = currentUser?.role === "buyer";
  const canBid =
    isBuyer && !isOwnerFarmer && lot?.status === "approved" && !isAuctionEnded;

  const buyerHasBid = Boolean(
    currentUser &&
      bids.some((b) => Number(b.buyer) === Number(currentUser.id))
  );
  const buyerIsLeading = Boolean(
    currentUser &&
      bids.length > 0 &&
      Number(bids[0].buyer) === Number(currentUser.id)
  );
  const buyerHighestBid =
    currentUser && buyerHasBid
      ? Math.max(
          ...bids
            .filter((b) => Number(b.buyer) === Number(currentUser.id))
            .map((b) => Number(b.amount))
        )
      : null;

  const validateClientBid = (rawValue) => {
    if (isAuctionEnded || lot?.status !== "approved") {
      return "Auction has closed. New bids are no longer accepted.";
    }
    const parsed = Number(rawValue);
    if (!rawValue || Number.isNaN(parsed) || parsed <= 0) {
      return "Please enter a valid positive bid amount.";
    }
    if (currentHighest !== null && parsed <= currentHighest) {
      return `Your bid must be higher than the current highest bid (₹${currentHighest.toFixed(
        2
      )}/kg).`;
    }
    if (currentHighest === null && lot?.price_per_kg && parsed < Number(lot.price_per_kg)) {
      return `Opening bid must be at least the expected price (₹${Number(
        lot.price_per_kg
      ).toFixed(2)}/kg).`;
    }
    return null;
  };

  const handlePlaceBid = async (e) => {
    e.preventDefault();
    setBidError("");
    setBidSuccess("");

    const validationMsg = validateClientBid(bidAmount);
    if (validationMsg) {
      setBidError(validationMsg);
      return;
    }

    setSubmitting(true);

    try {
      const res = await apiFetch(`/api/lots/${lotId}/bid/`, {
        method: "POST",
        body: JSON.stringify({ amount: bidAmount }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        if (res.status === 400) {
          void reloadLotDetails();
        }
        throw new Error(extractErrorMessage(data, "Unable to place bid."));
      }

      setBidSuccess(data.message || "Bid placed successfully!");
      setBidAmount("");
      setBids(Array.isArray(data.bids) ? data.bids : []);
      setLot((prev) =>
        prev
          ? {
              ...prev,
              highest_bid: data.highest_bid,
              highest_bidder: data.highest_bidder,
              bid_count: data.bid_count,
              user_bid_status: data.user_bid_status || "leading",
              user_highest_bid: data.user_highest_bid || data.highest_bid,
            }
          : prev
      );
      if (onBidPlaced) {
        onBidPlaced();
      }
    } catch (err) {
      setBidError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const parsedEnteredAmount = Number(bidAmount);
  const estimatedOrderTotal =
    !Number.isNaN(parsedEnteredAmount) && parsedEnteredAmount > 0 && lot?.quantity
      ? parsedEnteredAmount * Number(lot.quantity)
      : null;

  const imgSrc = resolveMediaUrl(lot?.image);

  const statusBadgeClass =
    lot?.status === "approved"
      ? "bg-green-100 text-green-800"
      : lot?.status === "sold"
      ? "bg-emerald-100 text-emerald-900"
      : lot?.status === "unsold"
      ? "bg-gray-200 text-gray-700"
      : lot?.status === "rejected"
      ? "bg-red-100 text-red-700"
      : "bg-yellow-100 text-yellow-800";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white shadow-2xl">
        {/* Top bar */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#e5dfcf] bg-white px-6 py-4">
          <div className="flex items-center gap-2">
            <Gavel className="text-[#315d3d]" size={20} />
            <h2 className="text-lg font-bold text-[#203d2e] sm:text-xl">
              {lot?.lot_name || "Cardamom Lot Details"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-xl p-2 text-gray-500 transition hover:bg-[#f5f2e8] hover:text-[#203d2e]"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-[#315d3d]">
              <Loader2 className="h-8 w-8 animate-spin" />
              <p className="text-sm font-semibold">Loading lot &amp; auction history...</p>
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          ) : (
            <div className="space-y-6">
              {/* Lot overview */}
              <div className="grid gap-6 md:grid-cols-2">
                <div className="overflow-hidden rounded-2xl border border-[#e5dfcf] bg-[#f5f2e8]">
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={lot.lot_name}
                      className="h-60 w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-60 flex-col items-center justify-center text-[#315d3d]/60">
                      <Leaf size={44} />
                      <span className="mt-2 text-xs font-medium">No image uploaded</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-col justify-between space-y-4">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${statusBadgeClass}`}
                      >
                        {lot.status === "unsold" ? "Closed (No Bids)" : lot.status}
                      </span>
                      <span className="flex items-center gap-1 text-xs font-medium text-gray-500">
                        <User size={14} />
                        Farmer: {lot.farmer_username || `#${lot.farmer}`}
                      </span>
                    </div>

                    {lot.status === "approved" && lot.auction_end_time && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#faf8f2] px-3 py-2">
                        <CountdownTimer
                          endTime={lot.auction_end_time}
                          onExpire={handleTimerExpire}
                        />
                        <span className="text-[11px] text-gray-500">
                          Ends: {new Date(lot.auction_end_time).toLocaleString()}
                        </span>
                      </div>
                    )}

                    <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                      <div className="rounded-xl bg-[#f5f2e8] p-3">
                        <p className="flex items-center gap-1 text-xs text-gray-500">
                          <Package size={13} /> Quantity
                        </p>
                        <p className="mt-0.5 font-bold text-[#203d2e]">{lot.quantity} kg</p>
                      </div>

                      <div className="rounded-xl bg-[#f5f2e8] p-3">
                        <p className="text-xs text-gray-500">Expected Price</p>
                        <p className="mt-0.5 font-bold text-[#203d2e]">
                          ₹{lot.price_per_kg}/kg
                        </p>
                      </div>

                      <div className="rounded-xl bg-[#f5f2e8] p-3">
                        <p className="flex items-center gap-1 text-xs text-gray-500">
                          <MapPin size={13} /> Location
                        </p>
                        <p className="mt-0.5 font-semibold text-[#203d2e]">
                          {lot.location || "Not specified"}
                        </p>
                      </div>

                      <div className="rounded-xl bg-[#f5f2e8] p-3">
                        <p className="flex items-center gap-1 text-xs text-gray-500">
                          <Award size={13} /> Grade
                        </p>
                        <p className="mt-0.5 font-semibold text-[#203d2e]">
                          {lot.grade || "Ungraded"}
                        </p>
                      </div>

                      <div className="rounded-xl bg-[#f5f2e8] p-3">
                        <p className="flex items-center gap-1 text-xs text-gray-500">
                          <Droplets size={13} /> Moisture
                        </p>
                        <p className="mt-0.5 font-semibold text-[#203d2e]">{lot.moisture}%</p>
                      </div>

                      <div className="rounded-xl bg-[#f5f2e8] p-3">
                        <p className="flex items-center gap-1 text-xs text-gray-500">
                          <Calendar size={13} /> Harvest Date
                        </p>
                        <p className="mt-0.5 font-semibold text-[#203d2e]">
                          {lot.harvest_date}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {lot.description && (
                <div className="rounded-2xl border border-[#e5dfcf] bg-[#faf8f2] p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
                    Description
                  </p>
                  <p className="mt-1 text-sm text-[#233d2e]">{lot.description}</p>
                </div>
              )}

              {/* Winner Banner when Sold */}
              {lot.status === "sold" && (
                <div className="rounded-2xl border border-emerald-200 bg-[#e9f0e7] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="rounded-xl bg-[#315d3d] p-2.5 text-[#dfbd70]">
                        <Trophy size={20} />
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-[#315d3d]">
                          Auction Completed — Sold
                        </p>
                        <h3 className="text-lg font-bold text-[#203d2e]">
                          Winner: {lot.winner_username || "Highest Bidder"}
                          {currentUser && Number(lot.winner) === Number(currentUser.id)
                            ? " (You!)"
                            : ""}
                        </h3>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#dfbd70] px-3 py-1 text-xs font-bold text-[#203d2e]">
                      <CreditCard size={13} />
                      {lot.payment_status_display || "Pending Payment"}
                    </span>
                  </div>

                  <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                    <div className="rounded-xl bg-white p-3">
                      <p className="text-xs text-gray-500">Winning Bid</p>
                      <p className="font-bold text-[#315d3d]">₹{lot.winning_bid}/kg</p>
                    </div>
                    <div className="rounded-xl bg-white p-3">
                      <p className="text-xs text-gray-500">Total Value</p>
                      <p className="font-bold text-[#203d2e]">
                        ₹
                        {Number(
                          lot.total_winning_amount ||
                            Number(lot.winning_bid) * Number(lot.quantity)
                        ).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white p-3">
                      <p className="text-xs text-gray-500">Closed At</p>
                      <p className="font-semibold text-[#203d2e]">
                        {lot.closed_at
                          ? new Date(lot.closed_at).toLocaleString()
                          : "Completed"}
                      </p>
                    </div>
                  </div>

                  {(lot.winner_email || lot.winner_phone) && (
                    <p className="mt-3 text-xs text-gray-600">
                      Winner Contact: {lot.winner_email || "—"} •{" "}
                      {lot.winner_phone || "—"}
                    </p>
                  )}
                </div>
              )}

              {/* Unsold Banner */}
              {lot.status === "unsold" && (
                <div className="rounded-2xl border border-gray-200 bg-gray-100 p-4 text-sm text-gray-700">
                  <p className="font-bold text-[#203d2e]">
                    Auction Ended Without Bids
                  </p>
                  <p className="mt-1 text-xs text-gray-600">
                    This lot reached its auction end time with zero bids placed and is now closed.
                  </p>
                </div>
              )}

              {/* Current Highest Bid Banner */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#203d2e] p-5 text-white">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-semibold uppercase tracking-widest text-[#dfbd70]">
                      Auction Status
                    </p>
                    {isBuyer && buyerHasBid && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          lot.status === "sold"
                            ? Number(lot.winner) === Number(currentUser?.id)
                              ? "bg-green-400/20 text-green-200 ring-1 ring-green-300/40"
                              : "bg-red-400/20 text-red-200 ring-1 ring-red-300/40"
                            : buyerIsLeading
                            ? "bg-green-400/20 text-green-200 ring-1 ring-green-300/40"
                            : "bg-amber-400/20 text-amber-200 ring-1 ring-amber-300/40"
                        }`}
                      >
                        {lot.status === "sold" ? (
                          Number(lot.winner) === Number(currentUser?.id) ? (
                            <>
                              <Trophy size={12} /> You Won
                            </>
                          ) : (
                            "Auction Lost"
                          )
                        ) : buyerIsLeading ? (
                          <>
                            <TrendingUp size={12} /> You are Leading
                          </>
                        ) : (
                          <>
                            <AlertCircle size={12} /> You were Outbid
                          </>
                        )}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-2xl font-bold">
                    {currentHighest !== null
                      ? `${
                          lot.status === "sold" ? "Final Winning Bid" : "Current Highest Bid"
                        }: ₹${currentHighest.toFixed(2)}/kg`
                      : `Opening Price: ₹${Number(lot.price_per_kg).toFixed(2)}/kg`}
                  </p>
                  <p className="mt-1 text-xs text-white/75">
                    {bids.length === 0
                      ? isAuctionEnded
                        ? "Auction ended with no bids."
                        : "No bids placed yet. Be the first buyer to bid."
                      : `${bids.length} bid(s) received • ${
                          lot.status === "sold" ? "Winner" : "Top bidder"
                        }: ${
                          lot.winner_username ||
                          lot.highest_bidder ||
                          bids[0]?.buyer_username
                        }`}
                    {buyerHighestBid !== null && !buyerIsLeading
                      ? ` • Your highest bid: ₹${buyerHighestBid.toFixed(2)}/kg`
                      : ""}
                  </p>
                </div>
                {currentHighest !== null && (
                  <div className="rounded-xl bg-white/10 px-4 py-2 text-right">
                    <p className="text-xs text-white/75">Total Lot Value at Top Bid</p>
                    <p className="text-lg font-bold text-[#dfbd70]">
                      ₹
                      {(currentHighest * Number(lot.quantity)).toLocaleString("en-IN", {
                        maximumFractionDigits: 2,
                      })}
                    </p>
                  </div>
                )}
              </div>

              {/* Place Bid Form or Role / Closed Restriction Notice */}
              {canBid ? (
                <form
                  onSubmit={handlePlaceBid}
                  noValidate
                  className="rounded-2xl border border-[#315d3d]/25 bg-[#e9f0e7]/60 p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-[#203d2e]">Place Your Bid</h3>
                    <span className="text-xs font-semibold text-[#315d3d]">
                      Minimum required: ₹{minNextBid}/kg
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-gray-600">
                    {currentHighest !== null
                      ? `Enter an amount strictly greater than ₹${currentHighest.toFixed(
                          2
                        )}/kg.`
                      : `Opening bid must be at least the expected price of ₹${Number(
                          lot.price_per_kg
                        ).toFixed(2)}/kg.`}
                  </p>

                  {/* Quick bid increment buttons */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-gray-500">Quick fill:</span>
                    {[
                      { label: `Min (₹${minNextBid})`, val: baseMinBid },
                      { label: "+₹50", val: baseMinBid + 50 },
                      { label: "+₹100", val: baseMinBid + 100 },
                      { label: "+₹250", val: baseMinBid + 250 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setBidAmount(preset.val.toFixed(2));
                          setBidError("");
                        }}
                        className="rounded-lg border border-[#315d3d]/30 bg-white px-2.5 py-1 text-xs font-bold text-[#315d3d] transition hover:bg-[#315d3d] hover:text-white"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  {bidError && (
                    <div className="mt-3 flex items-center gap-2 rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700">
                      <AlertCircle size={16} className="shrink-0" />
                      <span>{bidError}</span>
                    </div>
                  )}

                  {bidSuccess && (
                    <div className="mt-3 flex items-center gap-2 rounded-xl bg-green-100 p-3 text-xs font-semibold text-green-800">
                      <CheckCircle2 size={16} className="shrink-0" />
                      <span>{bidSuccess}</span>
                    </div>
                  )}

                  <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                    <div className="relative flex-1">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-gray-500">
                        ₹
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        autoFocus={focusBid}
                        value={bidAmount}
                        onChange={(e) => {
                          setBidAmount(e.target.value);
                          if (bidError) setBidError("");
                        }}
                        placeholder={`Min ₹${minNextBid} per kg`}
                        className="w-full rounded-xl border border-[#d6cfb8] bg-white py-3 pl-8 pr-16 font-semibold text-[#203d2e] outline-none focus:border-[#315d3d]"
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-gray-500">
                        / kg
                      </span>
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex items-center justify-center gap-2 rounded-xl bg-[#315d3d] px-6 py-3 font-bold text-white transition hover:bg-[#244a30] disabled:opacity-60"
                    >
                      {submitting ? (
                        <>
                          <Loader2 size={17} className="animate-spin" />
                          Placing...
                        </>
                      ) : (
                        <>
                          <Gavel size={17} />
                          Submit Bid
                        </>
                      )}
                    </button>
                  </div>

                  {estimatedOrderTotal !== null && (
                    <p className="mt-2.5 text-xs font-medium text-[#203d2e]">
                      Estimated total for {lot.quantity} kg:{" "}
                      <span className="font-bold text-[#315d3d]">
                        ₹
                        {estimatedOrderTotal.toLocaleString("en-IN", {
                          maximumFractionDigits: 2,
                        })}
                      </span>
                    </p>
                  )}
                </form>
              ) : (
                <div className="rounded-2xl border border-[#e5dfcf] bg-[#faf8f2] p-4 text-sm text-gray-600">
                  {lot?.status === "sold"
                    ? "This lot has been sold. Further bidding is closed."
                    : lot?.status === "unsold" || isAuctionEnded
                    ? "This auction has ended. New bids can no longer be placed."
                    : isOwnerFarmer
                    ? "You are the owner of this cardamom lot. Farmers cannot bid on their own lots."
                    : currentUser?.role === "farmer"
                    ? "Only registered buyers can place bids in auctions."
                    : lot?.status !== "approved"
                    ? `Bidding is closed because this lot is currently "${lot?.status}".`
                    : "Sign in as a buyer to place a bid."}
                </div>
              )}

              {/* Bid History */}
              <div>
                <h3 className="mb-3 text-lg font-bold text-[#203d2e]">
                  Bid History ({bids.length})
                </h3>
                {bids.length === 0 ? (
                  <div className="rounded-2xl border border-[#e5dfcf] bg-[#faf8f2] p-6 text-center text-sm text-gray-500">
                    No bids have been placed on this lot yet.
                  </div>
                ) : (
                  <div className="divide-y divide-[#e5dfcf] overflow-hidden rounded-2xl border border-[#e5dfcf]">
                    {bids.map((bid, index) => {
                      const isMyBid =
                        currentUser && Number(bid.buyer) === Number(currentUser.id);
                      return (
                        <div
                          key={bid.id}
                          className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 ${
                            index === 0 ? "bg-[#e9f0e7]/50" : "bg-white"
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                                index === 0
                                  ? "bg-[#315d3d] text-white"
                                  : "bg-[#eae6d8] text-[#203d2e]"
                              }`}
                            >
                              #{index + 1}
                            </span>
                            <div>
                              <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-[#203d2e]">
                                <span>{bid.buyer_username}</span>
                                {isMyBid && (
                                  <span className="rounded-full bg-[#e9f0e7] px-2 py-0.5 text-[10px] font-bold text-[#315d3d]">
                                    You
                                  </span>
                                )}
                                {index === 0 && (
                                  <span className="rounded-full bg-[#dfbd70] px-2 py-0.5 text-[10px] font-bold uppercase text-[#203d2e]">
                                    {lot.status === "sold" ? "Winner" : "Highest"}
                                  </span>
                                )}
                              </p>
                              <p className="text-xs text-gray-500">
                                {new Date(bid.created_at).toLocaleString()}
                              </p>
                            </div>
                          </div>
                          <p className="text-base font-bold text-[#315d3d]">
                            ₹{Number(bid.amount).toFixed(2)} / kg
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
