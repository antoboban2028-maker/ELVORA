import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Leaf,
  Loader2,
  Search,
  MapPin,
  Award,
  Gavel,
  Eye,
  Package,
  SlidersHorizontal,
  RotateCcw,
  TrendingUp,
  AlertCircle,
  Droplets,
  Calendar,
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

export default function BrowseLots() {
  const [user, setUser] = useState(null);
  const [lots, setLots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Search, filter & sort controls
  const [search, setSearch] = useState("");
  const [gradeFilter, setGradeFilter] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [sortBy, setSortBy] = useState("newest");

  const [selectedModal, setSelectedModal] = useState(null);
  const navigate = useNavigate();

  const fetchLots = useCallback(async () => {
    try {
      const [profileRes, lotsRes] = await Promise.all([
        apiFetch("/api/accounts/profile/"),
        apiFetch("/api/lots/browse/"),
      ]);

      if (profileRes.status === 401 || lotsRes.status === 401) {
        clearAuthTokens();
        navigate("/login");
        return;
      }

      if (profileRes.ok) {
        setUser(await profileRes.json());
      }

      const data = await parseJsonSafe(lotsRes);
      if (!lotsRes.ok) {
        throw new Error(extractErrorMessage(data, "Unable to load cardamom lots."));
      }

      setLots(Array.isArray(data) ? data : []);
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
      await fetchLots();
    })();
  }, [fetchLots, navigate]);

  const gradeOptions = useMemo(() => {
    const set = new Set();
    lots.forEach((l) => {
      if (l.grade && l.grade.trim()) set.add(l.grade.trim());
    });
    return Array.from(set).sort();
  }, [lots]);

  const locationOptions = useMemo(() => {
    const set = new Set();
    lots.forEach((l) => {
      if (l.location && l.location.trim()) set.add(l.location.trim());
    });
    return Array.from(set).sort();
  }, [lots]);

  const hasActiveFilters = Boolean(
    search.trim() ||
      gradeFilter ||
      locationFilter ||
      minPrice ||
      maxPrice ||
      sortBy !== "newest"
  );

  const resetFilters = () => {
    setSearch("");
    setGradeFilter("");
    setLocationFilter("");
    setMinPrice("");
    setMaxPrice("");
    setSortBy("newest");
  };

  const filteredAndSortedLots = useMemo(() => {
    const minP = minPrice !== "" ? Number(minPrice) : null;
    const maxP = maxPrice !== "" ? Number(maxPrice) : null;
    const q = search.trim().toLowerCase();

    const filtered = lots.filter((lot) => {
      if (lot.status !== "approved") return false;

      if (q) {
        const matchesSearch =
          lot.lot_name?.toLowerCase().includes(q) ||
          lot.farmer_username?.toLowerCase().includes(q);
        if (!matchesSearch) return false;
      }

      if (gradeFilter && (lot.grade || "").trim() !== gradeFilter) {
        return false;
      }

      if (locationFilter && (lot.location || "").trim() !== locationFilter) {
        return false;
      }

      const effectivePrice = Number(lot.highest_bid || lot.price_per_kg);
      if (minP !== null && !Number.isNaN(minP) && effectivePrice < minP) {
        return false;
      }
      if (maxP !== null && !Number.isNaN(maxP) && effectivePrice > maxP) {
        return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      const priceA = Number(a.highest_bid || a.price_per_kg);
      const priceB = Number(b.highest_bid || b.price_per_kg);

      if (sortBy === "price_asc") {
        return priceA - priceB;
      }
      if (sortBy === "price_desc") {
        return priceB - priceA;
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [lots, search, gradeFilter, locationFilter, minPrice, maxPrice, sortBy]);

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role={user?.role || "buyer"} />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link
              to="/dashboard"
              className="mb-2 inline-flex items-center gap-2 text-sm font-semibold text-[#315d3d] hover:underline"
            >
              <ArrowLeft size={17} /> Back to Dashboard
            </Link>
            <h1 className="text-2xl font-bold text-[#203d2e] sm:text-3xl">
              Browse Approved Cardamom Lots
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Search verified cardamom lots by name or farmer, filter by grade, location, and price, and place bids.
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white px-4 py-2 text-xs font-semibold text-[#203d2e]">
            Showing{" "}
            <span className="font-bold text-[#315d3d]">
              {filteredAndSortedLots.length}
            </span>{" "}
            of {lots.length} approved lot(s)
          </div>
        </div>

        {/* Search, Filter & Sort Toolbar */}
        <section className="mb-7 rounded-3xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#203d2e]">
              <SlidersHorizontal size={16} className="text-[#315d3d]" />
              Search, Filter &amp; Sort
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#f5f2e8] px-3 py-1.5 text-xs font-bold text-[#315d3d] hover:bg-[#eae6d8]"
              >
                <RotateCcw size={13} /> Clear Filters
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            {/* Search by lot name or farmer */}
            <div className="relative sm:col-span-2">
              <Search
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search lot name or farmer..."
                className="w-full rounded-xl border border-[#d6cfb8] bg-[#faf8f2] py-2.5 pl-10 pr-4 text-sm outline-none focus:border-[#315d3d] focus:bg-white"
              />
            </div>

            {/* Grade filter */}
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              aria-label="Filter by grade"
              className="w-full rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2.5 text-sm outline-none focus:border-[#315d3d] focus:bg-white"
            >
              <option value="">All Grades</option>
              {gradeOptions.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            {/* Location filter */}
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              aria-label="Filter by location"
              className="w-full rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2.5 text-sm outline-none focus:border-[#315d3d] focus:bg-white"
            >
              <option value="">All Locations</option>
              {locationOptions.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>

            {/* Price range */}
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                step="1"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder="Min ₹"
                aria-label="Minimum price per kg"
                className="w-1/2 rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2.5 text-sm outline-none focus:border-[#315d3d] focus:bg-white"
              />
              <input
                type="number"
                min="0"
                step="1"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="Max ₹"
                aria-label="Maximum price per kg"
                className="w-1/2 rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2.5 text-sm outline-none focus:border-[#315d3d] focus:bg-white"
              />
            </div>

            {/* Sort */}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort lots"
              className="w-full rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2.5 text-sm font-medium outline-none focus:border-[#315d3d] focus:bg-white"
            >
              <option value="newest">Sort: Newest Lots</option>
              <option value="price_asc">Sort: Lowest Price</option>
              <option value="price_desc">Sort: Highest Price</option>
            </select>
          </div>
        </section>

        {error && (
          <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-[#315d3d]">
            <Loader2 className="h-8 w-8 animate-spin" />
            <p className="text-sm font-semibold">Loading approved cardamom lots...</p>
          </div>
        ) : filteredAndSortedLots.length === 0 ? (
          <div className="rounded-3xl border border-[#e5dfcf] bg-white p-12 text-center shadow-sm">
            <Leaf size={42} className="mx-auto mb-3 text-[#315d3d]" />
            <p className="font-semibold text-[#203d2e]">
              {hasActiveFilters
                ? "No approved cardamom lots match your search or filter criteria."
                : "No approved cardamom lots available yet."}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#315d3d] px-4 py-2 text-xs font-bold text-white hover:bg-[#244a30]"
              >
                <RotateCcw size={14} /> Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filteredAndSortedLots.map((lot) => {
              const imgSrc = resolveMediaUrl(lot.image);
              const isOwnLot =
                user && Number(user.id) === Number(lot.farmer);
              const canPlaceBid = user?.role === "buyer" && !isOwnLot;

              return (
                <div
                  key={lot.id}
                  className="flex flex-col justify-between overflow-hidden rounded-3xl border border-[#e5dfcf] bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div>
                    <div className="relative">
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={lot.lot_name}
                          className="h-48 w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-48 items-center justify-center bg-[#eae6d8] text-[#315d3d]/50">
                          <Leaf size={40} />
                        </div>
                      )}

                      {lot.user_bid_status && (
                        <span
                          className={`absolute left-3 top-3 inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold shadow ${
                            lot.user_bid_status === "leading"
                              ? "bg-green-700 text-white"
                              : "bg-amber-500 text-white"
                          }`}
                        >
                          {lot.user_bid_status === "leading" ? (
                            <>
                              <TrendingUp size={12} /> Leading
                            </>
                          ) : (
                            <>
                              <AlertCircle size={12} /> Outbid
                            </>
                          )}
                        </span>
                      )}
                    </div>

                    <div className="p-5">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-lg font-bold text-[#203d2e]">
                          {lot.lot_name}
                        </h2>
                        <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-bold text-green-800">
                          Approved
                        </span>
                      </div>

                      <p className="mt-1 text-xs text-gray-500">
                        Farmer: {lot.farmer_username || `#${lot.farmer}`}
                      </p>

                      {lot.auction_end_time && (
                        <div className="mt-2.5">
                          <CountdownTimer
                            endTime={lot.auction_end_time}
                            onExpire={fetchLots}
                            compact
                          />
                        </div>
                      )}

                      <div className="mt-4 space-y-2 text-sm text-gray-700">
                        <p className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-gray-500">
                            <Package size={14} /> Quantity
                          </span>
                          <span className="font-semibold">{lot.quantity} kg</span>
                        </p>
                        <p className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-gray-500">
                            <MapPin size={14} /> Location
                          </span>
                          <span className="font-semibold">
                            {lot.location || "Not specified"}
                          </span>
                        </p>
                        <p className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-gray-500">
                            <Award size={14} /> Grade
                          </span>
                          <span className="font-semibold">
                            {lot.grade || "Ungraded"}
                          </span>
                        </p>
                        <p className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-gray-500">
                            <Droplets size={14} /> Moisture
                          </span>
                          <span className="font-semibold">{lot.moisture}%</span>
                        </p>
                        <p className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-gray-500">
                            <Calendar size={14} /> Harvest
                          </span>
                          <span className="font-semibold">{lot.harvest_date}</span>
                        </p>
                        <p className="flex items-center justify-between">
                          <span className="text-gray-500">Expected Price</span>
                          <span className="font-bold text-[#203d2e]">
                            ₹{lot.price_per_kg}/kg
                          </span>
                        </p>
                      </div>

                      <div className="mt-4 rounded-2xl bg-[#f5f2e8] p-3 text-xs">
                        {lot.highest_bid ? (
                          <div className="flex items-center justify-between font-bold text-[#315d3d]">
                            <span>Highest Bid ({lot.bid_count})</span>
                            <span>₹{lot.highest_bid}/kg</span>
                          </div>
                        ) : (
                          <span className="text-gray-500">
                            No bids yet • Opening ₹{lot.price_per_kg}/kg
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-2.5 border-t border-[#e5dfcf] bg-[#faf8f2] p-4">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedModal({ lotId: lot.id, lot, focusBid: false })
                      }
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#315d3d] bg-white py-2.5 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                    >
                      <Eye size={15} /> View Details
                    </button>
                    {canPlaceBid && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedModal({ lotId: lot.id, lot, focusBid: true })
                        }
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#315d3d] py-2.5 text-xs font-bold text-white hover:bg-[#244a30]"
                      >
                        <Gavel size={15} /> Place Bid
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {selectedModal && (
        <LotAuctionModal
          lotId={selectedModal.lotId}
          initialLot={selectedModal.lot}
          currentUser={user}
          focusBid={selectedModal.focusBid}
          onClose={() => setSelectedModal(null)}
          onBidPlaced={fetchLots}
        />
      )}
    </div>
  );
}
