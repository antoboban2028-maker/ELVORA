import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  CalendarPlus,
  Clock,
  Eye,
  Flame,
  Loader2,
  MapPin,
  Package,
  Phone,
  RotateCcw,
  Search,
  SlidersHorizontal,
  User,
  X,
} from "lucide-react";
import Navbar from "./Navbar";
import DryerSubNav from "./DryerSubNav";
import DryerBookingForm from "./DryerBookingForm";
import {
  apiFetch,
  clearAuthTokens,
  extractErrorMessage,
  parseJsonSafe,
  resolveMediaUrl,
} from "./api";

export default function AvailableDryers() {
  const [user, setUser] = useState(null);
  const [dryers, setDryers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);

  const [search, setSearch] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");

  const [detailDryer, setDetailDryer] = useState(null);
  const [bookingDryer, setBookingDryer] = useState(null);
  const navigate = useNavigate();

  const fetchDryers = useCallback(async () => {
    try {
      const [profileRes, dryersRes] = await Promise.all([
        apiFetch("/api/accounts/profile/"),
        apiFetch("/api/dryers/available/"),
      ]);

      if (profileRes.status === 401 || dryersRes.status === 401) {
        clearAuthTokens();
        navigate("/login");
        return;
      }

      if (profileRes.ok) {
        const profile = await profileRes.json();
        setUser(profile);
        if (profile.role !== "farmer" && profile.role !== "admin") {
          navigate("/dashboard");
          return;
        }
      }

      const data = await parseJsonSafe(dryersRes);
      if (!dryersRes.ok) {
        throw new Error(
          extractErrorMessage(data, "Unable to load available dryers.")
        );
      }

      setDryers(Array.isArray(data) ? data : []);
      setError("");
    } catch (err) {
      setError(err.message || "Failed to load available dryers.");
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
      await fetchDryers();
    })();
  }, [fetchDryers, navigate]);

  const locationOptions = useMemo(() => {
    const set = new Set();
    dryers.forEach((d) => {
      if (d.location && d.location.trim()) set.add(d.location.trim());
    });
    return Array.from(set).sort();
  }, [dryers]);

  const typeOptions = useMemo(() => {
    const set = new Set();
    dryers.forEach((d) => {
      if (d.dryer_type && d.dryer_type.trim()) set.add(d.dryer_type.trim());
    });
    return Array.from(set).sort();
  }, [dryers]);

  const hasActiveFilters = Boolean(search.trim() || locationFilter || typeFilter);

  const resetFilters = () => {
    setSearch("");
    setLocationFilter("");
    setTypeFilter("");
  };

  const filteredDryers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dryers.filter((d) => {
      if (d.status !== "approved") return false;
      if (q) {
        const match =
          d.dryer_name?.toLowerCase().includes(q) ||
          d.owner_name?.toLowerCase().includes(q) ||
          d.dryer_type?.toLowerCase().includes(q) ||
          d.location?.toLowerCase().includes(q) ||
          d.description?.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (locationFilter && (d.location || "").trim() !== locationFilter) {
        return false;
      }
      if (typeFilter && (d.dryer_type || "").trim() !== typeFilter) {
        return false;
      }
      return true;
    });
  }, [dryers, search, locationFilter, typeFilter]);

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role={user?.role || "farmer"} />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link
              to="/dryers"
              className="mb-2 inline-flex items-center gap-2 text-sm font-semibold text-[#315d3d] hover:underline"
            >
              <ArrowLeft size={17} /> Back to Dryer Management
            </Link>
            <h1 className="text-2xl font-bold text-[#203d2e] sm:text-3xl">
              Available Cardamom Dryers
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Browse administrator-approved cardamom drying facilities and request a booking.
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white px-4 py-2 text-xs font-semibold text-[#203d2e]">
            Showing{" "}
            <span className="font-bold text-[#315d3d]">
              {filteredDryers.length}
            </span>{" "}
            of {dryers.length} approved dryer(s)
          </div>
        </div>

        <DryerSubNav />

        {feedback && (
          <div className="mb-6 flex items-center justify-between rounded-2xl border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-800">
            <span>{feedback}</span>
            <Link
              to="/dryers"
              className="ml-4 text-xs font-bold text-[#315d3d] underline"
            >
              View in My Bookings
            </Link>
          </div>
        )}

        {/* Search & Location Filter Toolbar */}
        <section className="mb-7 rounded-3xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#203d2e]">
              <SlidersHorizontal size={16} className="text-[#315d3d]" />
              Search &amp; Filter Approved Dryers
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

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative sm:col-span-2">
              <Search
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search dryer name, owner, location, or type..."
                className="w-full rounded-xl border border-[#d6cfb8] bg-[#faf8f2] py-2.5 pl-10 pr-4 text-sm outline-none focus:border-[#315d3d] focus:bg-white"
              />
            </div>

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

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by dryer type"
              className="w-full rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2.5 text-sm outline-none focus:border-[#315d3d] focus:bg-white"
            >
              <option value="">All Dryer Types</option>
              {typeOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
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
            <p className="text-sm font-semibold">Loading available dryers...</p>
          </div>
        ) : filteredDryers.length === 0 ? (
          <div className="rounded-3xl border border-[#e5dfcf] bg-white p-12 text-center shadow-sm">
            <Flame size={42} className="mx-auto mb-3 text-[#315d3d]" />
            <p className="font-semibold text-[#203d2e]">
              {hasActiveFilters
                ? "No approved dryers match your search or location filter."
                : "No approved cardamom dryers are available yet."}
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
            {filteredDryers.map((dryer) => {
              const imgSrc = resolveMediaUrl(dryer.image);
              const isOwnDryer =
                user && Number(user.id) === Number(dryer.owner);

              return (
                <div
                  key={dryer.id}
                  className="flex flex-col justify-between overflow-hidden rounded-3xl border border-[#e5dfcf] bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div>
                    <div className="relative">
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={dryer.dryer_name}
                          className="h-48 w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-48 items-center justify-center bg-[#eae6d8] text-[#315d3d]/50">
                          <Flame size={40} />
                        </div>
                      )}

                      {isOwnDryer && (
                        <span className="absolute left-3 top-3 rounded-full bg-[#203d2e] px-3 py-1 text-xs font-bold text-[#dfbd70] shadow">
                          Your Dryer
                        </span>
                      )}
                    </div>

                    <div className="p-5">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-lg font-bold text-[#203d2e]">
                          {dryer.dryer_name}
                        </h2>
                        <span className="shrink-0 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-bold text-green-800">
                          Approved
                        </span>
                      </div>

                      <div className="mt-4 space-y-2 text-sm text-gray-700">
                        <p className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-gray-500">
                            <MapPin size={14} /> Location
                          </span>
                          <span className="font-semibold text-[#203d2e]">
                            {dryer.location}
                          </span>
                        </p>
                        <p className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-gray-500">
                            <Flame size={14} /> Dryer Type
                          </span>
                          <span className="font-semibold text-[#203d2e]">
                            {dryer.dryer_type}
                          </span>
                        </p>
                        <p className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-gray-500">
                            <Package size={14} /> Capacity
                          </span>
                          <span className="font-semibold text-[#203d2e]">
                            {dryer.max_capacity_kg} kg
                          </span>
                        </p>
                        <p className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-gray-500">
                            <Clock size={14} /> Operating Hours
                          </span>
                          <span className="font-semibold text-[#203d2e]">
                            {dryer.operating_hours}
                          </span>
                        </p>
                        <p className="flex items-center justify-between">
                          <span className="text-gray-500">Charge per kg</span>
                          <span className="font-bold text-[#315d3d]">
                            ₹{dryer.charge_per_kg}/kg
                          </span>
                        </p>
                      </div>

                      <div className="mt-4 rounded-2xl bg-[#f5f2e8] p-3 text-xs text-gray-700">
                        <p className="flex items-center gap-1.5 font-bold text-[#203d2e]">
                          <User size={13} className="text-[#315d3d]" />
                          Contact: {dryer.owner_name}
                        </p>
                        <p className="mt-1 flex items-center gap-1.5 font-semibold text-[#315d3d]">
                          <Phone size={12} />
                          {dryer.contact_number}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-2.5 border-t border-[#e5dfcf] bg-[#faf8f2] p-4">
                    <button
                      type="button"
                      onClick={() => setDetailDryer(dryer)}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#315d3d] bg-white py-2.5 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                    >
                      <Eye size={15} /> View Details
                    </button>
                    {!isOwnDryer && (
                      <button
                        type="button"
                        onClick={() => setBookingDryer(dryer)}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#315d3d] py-2.5 text-xs font-bold text-white hover:bg-[#244a30]"
                      >
                        <CalendarPlus size={15} /> Book Dryer
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Dryer Full Details Modal */}
      {detailDryer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-[#203d2e]">
                  {detailDryer.dryer_name}
                </h2>
                <p className="text-xs text-gray-500">
                  {detailDryer.dryer_type} • {detailDryer.location}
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
              <p>
                Owner:{" "}
                <span className="font-semibold text-[#203d2e]">
                  {detailDryer.owner_name}
                </span>
              </p>
              <p>
                Contact:{" "}
                <span className="font-semibold text-[#315d3d]">
                  {detailDryer.contact_number}
                </span>
              </p>
              <p>
                Max Capacity:{" "}
                <span className="font-semibold text-[#203d2e]">
                  {detailDryer.max_capacity_kg} kg
                </span>
              </p>
              <p>
                Charge:{" "}
                <span className="font-bold text-[#315d3d]">
                  ₹{detailDryer.charge_per_kg}/kg
                </span>
              </p>
              <p className="sm:col-span-2">
                Operating Hours:{" "}
                <span className="font-semibold text-[#203d2e]">
                  {detailDryer.operating_hours}
                </span>
              </p>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-gray-600">
              {detailDryer.description || "No additional description provided."}
            </p>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setDetailDryer(null)}
                className="flex-1 rounded-xl border border-[#e5dfcf] py-2.5 text-sm font-semibold text-[#233d2e] hover:bg-[#f5f2e8]"
              >
                Close
              </button>
              {user && Number(user.id) !== Number(detailDryer.owner) && (
                <button
                  type="button"
                  onClick={() => {
                    const chosen = detailDryer;
                    setDetailDryer(null);
                    setBookingDryer(chosen);
                  }}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-2.5 text-sm font-bold text-white hover:bg-[#244a30]"
                >
                  <CalendarPlus size={16} /> Book This Dryer
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Book Dryer Modal */}
      {bookingDryer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl sm:p-7">
            <div className="mb-4 flex items-start justify-between gap-2 border-b border-[#e5dfcf] pb-3">
              <div>
                <h2 className="text-xl font-bold text-[#203d2e]">
                  Request Dryer Booking
                </h2>
                <p className="text-xs text-gray-500">
                  Submit your drying date, time, and batch quantity to {bookingDryer.owner_name}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBookingDryer(null)}
                className="rounded-xl p-1.5 text-gray-500 hover:bg-[#f5f2e8]"
              >
                <X size={18} />
              </button>
            </div>

            <DryerBookingForm
              dryers={dryers}
              initialDryerId={bookingDryer.id}
              defaultContact={user?.phone || ""}
              currentUserId={user?.id ?? null}
              lockDryer
              onCancel={() => setBookingDryer(null)}
              onSuccess={(msg) => {
                setBookingDryer(null);
                setFeedback(msg);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
