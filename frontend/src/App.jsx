import { useCallback, useEffect, useState } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  useNavigate,
  useLocation,
} from "react-router-dom";
import Login from "./Login";
import Register from "./Register";
import AddLot from "./AddLot";
import MyLots from "./MyLots";
import BrowseLots from "./BrowseLots";
import MyBids from "./MyBids";
import AdminDashboard from "./AdminDashboard";
import AIGrading from "./AIGrading";
import PricePrediction from "./PricePrediction";
import DryerManagement from "./DryerManagement";
import RegisterDryer from "./RegisterDryer";
import AvailableDryers from "./AvailableDryers";
import BookDryer from "./BookDryer";
import AdminDryerManagement from "./AdminDryerManagement";
import BuyerPayments from "./BuyerPayments";
import FarmerPayments from "./FarmerPayments";
import AdminPayments from "./AdminPayments";
import NotificationCenter from "./NotificationCenter";
import Navbar from "./Navbar";
import LotAuctionModal from "./LotAuctionModal";
import EditLotModal from "./EditLotModal";
import CountdownTimer from "./CountdownTimer";
import {
  apiFetch,
  clearAuthTokens,
  extractErrorMessage,
  parseJsonSafe,
  resolveMediaUrl,
} from "./api";
import {
  Gavel,
  LineChart,
  ScanLine,
  ShieldCheck,
  Sprout,
  ShoppingBag,
  ArrowRight,
  Leaf,
  Package,
  TrendingUp,
  Loader2,
  User,
  Mail,
  Phone,
  Plus,
  Pencil,
  Trash2,
  Eye,
  MapPin,
  Award,
  CheckCircle,
  Clock,
  XCircle,
  AlertTriangle,
  AlertCircle,
  Activity,
  Trophy,
  CreditCard,
  Flame,
} from "lucide-react";

const features = [
  {
    icon: ScanLine,
    title: "AI Cardamom Grading",
    text: "Upload a cardamom image and identify its quality grade with AI-assisted analysis.",
  },
  {
    icon: LineChart,
    title: "Price Prediction",
    text: "Get estimated cardamom prices using historical auction data and market trends.",
  },
  {
    icon: Gavel,
    title: "Online Auctions",
    text: "Farmers list their cardamom lots and buyers participate in transparent online bidding.",
  },
];

const roles = [
  {
    icon: Sprout,
    title: "Farmers",
    text: "Upload harvest details, manage cardamom lots and track auction results.",
  },
  {
    icon: ShoppingBag,
    title: "Buyers",
    text: "Explore available lots, compare quality and participate in auctions.",
  },
  {
    icon: ShieldCheck,
    title: "Administrators",
    text: "Manage users, verify products, monitor auctions and transactions.",
  },
];

function Home() {
  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
        <Link to="/" className="flex items-center gap-2">
          <Leaf className="h-8 w-8 text-[#315d3d]" />
          <span className="text-2xl font-bold tracking-wide">ELVORA</span>
        </Link>

        <nav className="hidden items-center gap-8 text-sm font-medium md:flex">
          <a href="#home" className="hover:text-[#a47b32]">Home</a>
          <a href="#features" className="hover:text-[#a47b32]">Features</a>
          <a href="#about" className="hover:text-[#a47b32]">About</a>
          <a href="#contact" className="hover:text-[#a47b32]">Contact</a>
        </nav>

        <div className="flex gap-3">
          <Link to="/login" className="rounded-lg px-4 py-2 font-semibold hover:bg-[#e9e4d5]">
            Sign In
          </Link>
          <Link to="/register" className="rounded-lg bg-[#315d3d] px-5 py-2 font-semibold text-white hover:bg-[#244a30]">
            Get Started
          </Link>
        </div>
      </header>

      <main>
        <section id="home" className="mx-auto max-w-7xl px-6 py-8 md:py-12">
          <div className="relative overflow-hidden rounded-[2rem] bg-[#203d2e] px-7 py-16 text-white md:px-16 md:py-24">
            <div className="absolute -right-20 -top-20 h-80 w-80 rounded-full bg-[#c49a45]/20 blur-3xl" />
            <div className="absolute -bottom-32 left-20 h-80 w-80 rounded-full bg-[#47794f]/40 blur-3xl" />

            <div className="relative max-w-3xl">
              <p className="mb-5 text-sm font-semibold uppercase tracking-[0.25em] text-[#dfbd70]">
                The Cardamom Trading Platform
              </p>

              <h1 className="text-5xl font-bold leading-tight md:text-7xl">
                Grade it. Price it.
                <span className="block text-[#dfbd70]">Auction it.</span>
              </h1>

              <p className="mt-6 max-w-2xl text-lg leading-relaxed text-white/80">
                ELVORA connects cardamom farmers and buyers with AI-assisted
                grading, price guidance and transparent online auctions.
              </p>

              <div className="mt-9 flex flex-wrap gap-4">
                <a href="#features" className="flex items-center gap-2 rounded-lg bg-[#dfbd70] px-7 py-3 font-bold text-[#203d2e] hover:bg-[#ebce8b]">
                  Explore Platform <ArrowRight size={18} />
                </a>
                <a href="#about" className="rounded-lg border border-white/40 px-7 py-3 font-semibold hover:bg-white/10">
                  Learn More
                </a>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-7xl px-6 py-14">
          <div className="mb-10 text-center">
            <p className="font-semibold uppercase tracking-widest text-[#a47b32]">
              What ELVORA offers
            </p>
            <h2 className="mt-3 text-3xl font-bold md:text-4xl">
              Smart Features for Smarter Trading
            </h2>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            {features.map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-2xl border border-[#e5dfcf] bg-white p-8 shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
                <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-[#e9f0e7] text-[#315d3d]">
                  <Icon size={28} />
                </div>
                <h3 className="mt-6 text-xl font-bold">{title}</h3>
                <p className="mt-3 leading-relaxed text-[#68766a]">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="about" className="mx-auto max-w-7xl px-6 py-14">
          <div className="rounded-3xl bg-[#eae6d8] p-8 md:p-12">
            <p className="font-semibold uppercase tracking-widest text-[#a47b32]">
              Designed for the Cardamom Industry
            </p>
            <h2 className="mt-3 text-3xl font-bold md:text-4xl">
              One Platform. Three Important Roles.
            </h2>

            <div className="mt-9 grid gap-6 md:grid-cols-3">
              {roles.map(({ icon: Icon, title, text }) => (
                <div key={title} className="flex gap-4 rounded-2xl bg-white p-6">
                  <Icon className="shrink-0 text-[#315d3d]" size={30} />
                  <div>
                    <h3 className="font-bold">{title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#68766a]">{text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer id="contact" className="mt-10 bg-[#203d2e] px-6 py-9 text-center text-white">
        <h2 className="text-2xl font-bold">ELVORA</h2>
        <p className="mt-2 text-sm text-white/70">
          Smart Cardamom Trading and Management System
        </p>
        <p className="mt-5 text-xs text-white/50">
          © 2026 ELVORA. All rights reserved.
        </p>
      </footer>
    </div>
  );
}

function DashboardCard({ icon: Icon, title, text, onClick }) {
  return (
    <div
      onClick={onClick}
      className="cursor-pointer rounded-2xl border border-[#e5dfcf] bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-md"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#e9f0e7] text-[#315d3d]">
        <Icon size={24} />
      </div>
      <h2 className="mt-4 text-lg font-bold text-[#203d2e]">{title}</h2>
      <p className="mt-1.5 text-sm leading-relaxed text-gray-500">{text}</p>
    </div>
  );
}

function Dashboard() {
  const [user, setUser] = useState(null);
  const [farmerLots, setFarmerLots] = useState([]);
  const [approvedLots, setApprovedLots] = useState([]);
  const [myBids, setMyBids] = useState([]);
  const [auctionActivity, setAuctionActivity] = useState([]);
  const [buyerResults, setBuyerResults] = useState({
    won_auctions: [],
    unsuccessful_auctions: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const routerLocation = useLocation();
  const [feedback, setFeedback] = useState(() =>
    routerLocation.state?.message
      ? { type: "success", text: routerLocation.state.message }
      : null
  );

  const [editingLot, setEditingLot] = useState(null);
  const [confirmDeleteLot, setConfirmDeleteLot] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [auctionModal, setAuctionModal] = useState(null);

  const loadDashboardData = useCallback(async () => {
    try {
      const profileRes = await apiFetch("/api/accounts/profile/");
      if (profileRes.status === 401) {
        clearAuthTokens();
        navigate("/login");
        return;
      }
      if (!profileRes.ok) {
        throw new Error("Unable to load your profile. Please sign in again.");
      }

      const profile = await profileRes.json();
      if (profile.role === "admin") {
        navigate("/admin-dashboard");
        return;
      }

      setUser(profile);

      if (profile.role === "farmer") {
        const lotsRes = await apiFetch("/api/lots/my-lots/");
        const lotsData = await parseJsonSafe(lotsRes);
        if (!lotsRes.ok) {
          throw new Error(extractErrorMessage(lotsData, "Failed to load your lots."));
        }
        setFarmerLots(Array.isArray(lotsData) ? lotsData : []);
      } else {
        const [browseRes, bidsRes, activityRes, resultsRes] = await Promise.all([
          apiFetch("/api/lots/browse/"),
          apiFetch("/api/lots/my-bids/"),
          apiFetch("/api/lots/auction-activity/"),
          apiFetch("/api/lots/buyer-results/"),
        ]);
        const browseData = await parseJsonSafe(browseRes);
        const bidsData = await parseJsonSafe(bidsRes);
        const activityData = await parseJsonSafe(activityRes);
        const resultsData = await parseJsonSafe(resultsRes);

        if (!browseRes.ok) {
          throw new Error(extractErrorMessage(browseData, "Failed to load approved lots."));
        }
        setApprovedLots(Array.isArray(browseData) ? browseData : []);
        setMyBids(bidsRes.ok && Array.isArray(bidsData) ? bidsData : []);
        setAuctionActivity(
          activityRes.ok && Array.isArray(activityData) ? activityData : []
        );
        if (resultsRes.ok && resultsData) {
          setBuyerResults({
            won_auctions: Array.isArray(resultsData.won_auctions)
              ? resultsData.won_auctions
              : [],
            unsuccessful_auctions: Array.isArray(resultsData.unsuccessful_auctions)
              ? resultsData.unsuccessful_auctions
              : [],
          });
        }
      }

      setError("");
    } catch (err) {
      setError(err.message || "Unable to load your dashboard.");
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    const token = localStorage.getItem("access_token");
    if (!token) {
      navigate("/login");
      return;
    }
    void (async () => {
      await loadDashboardData();
    })();
  }, [loadDashboardData, navigate]);

  const handleDeletePendingLot = async () => {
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
      await loadDashboardData();
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f5f2e8] text-[#315d3d]">
        <Loader2 className="h-9 w-9 animate-spin" />
        <p className="font-semibold">Loading your ELVORA dashboard...</p>
      </div>
    );
  }

  if (error || !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#f5f2e8] p-6 text-center">
        <p className="text-lg font-semibold text-red-700">
          {error || "Profile not found."}
        </p>
        <button
          onClick={() => {
            clearAuthTokens();
            navigate("/login");
          }}
          className="mt-5 rounded-xl bg-[#315d3d] px-6 py-3 font-semibold text-white"
        >
          Go to Login
        </button>
      </div>
    );
  }

  const isFarmer = user.role === "farmer";
  const pendingCount = farmerLots.filter((l) => l.status === "pending").length;
  const approvedCount = farmerLots.filter((l) => l.status === "approved").length;
  const soldCount = farmerLots.filter((l) => l.status === "sold").length;
  const rejectedCount = farmerLots.filter((l) => l.status === "rejected").length;
  const completedFarmerAuctions = farmerLots.filter(
    (l) => l.status === "sold" || l.status === "unsold"
  );

  const buyerLotStatusMap = new Map();
  myBids.forEach((b) => {
    if (b.lot_status === "approved") {
      if (!buyerLotStatusMap.has(b.lot)) {
        buyerLotStatusMap.set(b.lot, b.user_is_leading ?? b.is_highest_bid);
      } else if (b.user_is_leading ?? b.is_highest_bid) {
        buyerLotStatusMap.set(b.lot, true);
      }
    }
  });
  const leadingBidsCount = Array.from(buyerLotStatusMap.values()).filter(Boolean).length;
  const outbidBidsCount = Array.from(buyerLotStatusMap.values()).filter((v) => !v).length;

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role={user.role} />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
        {/* Profile & Welcome Banner */}
        <section className="grid gap-6 rounded-3xl bg-[#203d2e] p-6 text-white shadow-sm sm:p-8 lg:grid-cols-3 lg:items-center">
          <div className="lg:col-span-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#dfbd70]">
              ELVORA Trading Platform
            </p>
            <h1 className="mt-3 text-3xl font-bold sm:text-4xl">
              Welcome, {user.username}!
            </h1>
            <p className="mt-2 text-white/80">
              {isFarmer
                ? "Farmer Dashboard — manage cardamom harvest lots, monitor approvals, and inspect auction bids."
                : "Buyer Dashboard — explore approved cardamom lots, inspect grades, and place live bids."}
            </p>
            <span className="mt-4 inline-block rounded-full bg-[#dfbd70] px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-[#203d2e]">
              {user.role} Account
            </span>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-5 text-sm">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-[#dfbd70]">
              Profile Information
            </p>
            <div className="space-y-2 text-white/90">
              <p className="flex items-center gap-2">
                <User size={15} className="text-[#dfbd70]" />
                <span>{user.username}</span>
              </p>
              <p className="flex items-center gap-2 truncate">
                <Mail size={15} className="text-[#dfbd70]" />
                <span className="truncate">{user.email || "No email"}</span>
              </p>
              <p className="flex items-center gap-2">
                <Phone size={15} className="text-[#dfbd70]" />
                <span>{user.phone || "No phone"}</span>
              </p>
            </div>
          </div>
        </section>

        {feedback && (
          <div
            className={`mt-6 flex items-center justify-between rounded-2xl border p-4 text-sm font-medium ${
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

        {isFarmer ? (
          <>
            {/* Farmer Lot Statistics */}
            <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-gray-500">
                  <span className="text-sm font-medium">Total Lots</span>
                  <Package size={20} className="text-[#315d3d]" />
                </div>
                <p className="mt-2 text-3xl font-bold text-[#203d2e]">
                  {farmerLots.length}
                </p>
              </div>
              <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-gray-500">
                  <span className="text-sm font-medium">Pending Review</span>
                  <Clock size={20} className="text-yellow-600" />
                </div>
                <p className="mt-2 text-3xl font-bold text-yellow-700">
                  {pendingCount}
                </p>
              </div>
              <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-gray-500">
                  <span className="text-sm font-medium">Active Approved</span>
                  <CheckCircle size={20} className="text-[#315d3d]" />
                </div>
                <p className="mt-2 text-3xl font-bold text-[#315d3d]">
                  {approvedCount}
                </p>
              </div>
              <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-gray-500">
                  <span className="text-sm font-medium">Sold Lots</span>
                  <Trophy size={20} className="text-[#a47b32]" />
                </div>
                <p className="mt-2 text-3xl font-bold text-[#203d2e]">
                  {soldCount}
                </p>
              </div>
              <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-gray-500">
                  <span className="text-sm font-medium">Rejected Lots</span>
                  <XCircle size={20} className="text-red-600" />
                </div>
                <p className="mt-2 text-3xl font-bold text-red-700">
                  {rejectedCount}
                </p>
              </div>
            </section>

            {/* Quick Tools */}
            <section className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              <DashboardCard
                icon={Plus}
                title="Add Cardamom Lot"
                text="Submit new harvest details, moisture, location, and image for auction."
                onClick={() => navigate("/add-lot")}
              />
              <DashboardCard
                icon={Flame}
                title="Dryer Management"
                text="Register your cardamom dryer, browse approved dryers, or book drying capacity."
                onClick={() => navigate("/dryers")}
              />
              <DashboardCard
                icon={ScanLine}
                title="AI Cardamom Grading"
                text="Analyze uploaded cardamom images (Demo Heuristic Analyzer)."
                onClick={() => navigate("/ai-grading")}
              />
              <DashboardCard
                icon={LineChart}
                title="Price Prediction"
                text="Estimate expected cardamom prices using real historical records."
                onClick={() => navigate("/price-prediction")}
              />
            </section>

            {/* Farmer Submitted Lots */}
            <section className="mt-10">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold text-[#203d2e]">
                    My Submitted Lots
                  </h2>
                  <p className="text-sm text-gray-600">
                    Edit or delete pending lots, or view buyer bids on approved lots.
                  </p>
                </div>
                <Link
                  to="/add-lot"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#315d3d] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#244a30]"
                >
                  <Plus size={16} /> Submit Lot
                </Link>
              </div>

              {farmerLots.length === 0 ? (
                <div className="rounded-3xl border border-[#e5dfcf] bg-white p-10 text-center">
                  <Leaf size={40} className="mx-auto mb-3 text-[#315d3d]" />
                  <p className="font-semibold text-[#203d2e]">
                    You haven&apos;t submitted any cardamom lots yet.
                  </p>
                  <Link
                    to="/add-lot"
                    className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#315d3d] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#244a30]"
                  >
                    <Plus size={16} /> Add Your First Lot
                  </Link>
                </div>
              ) : (
                <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {farmerLots.map((lot) => {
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
                              className="h-44 w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-44 items-center justify-center bg-[#eae6d8] text-[#315d3d]/50">
                              <Leaf size={36} />
                            </div>
                          )}

                          <div className="p-5">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-lg font-bold text-[#203d2e]">
                                {lot.lot_name}
                              </h3>
                              <span
                                className={`rounded-full px-2.5 py-1 text-xs font-bold capitalize ${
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
                              <div className="mt-2">
                                <CountdownTimer
                                  endTime={lot.auction_end_time}
                                  onExpire={loadDashboardData}
                                  compact
                                />
                              </div>
                            )}

                            <div className="mt-3 space-y-1 text-sm text-gray-600">
                              <p>
                                Quantity:{" "}
                                <span className="font-semibold text-[#203d2e]">
                                  {lot.quantity} kg
                                </span>
                              </p>
                              <p>
                                Expected Price:{" "}
                                <span className="font-semibold text-[#203d2e]">
                                  ₹{lot.price_per_kg}/kg
                                </span>
                              </p>
                              <p>Moisture: {lot.moisture}%</p>
                              {lot.location && (
                                <p className="flex items-center gap-1">
                                  <MapPin size={13} className="text-[#315d3d]" />
                                  {lot.location}
                                </p>
                              )}
                              {lot.grade && (
                                <p className="flex items-center gap-1">
                                  <Award size={13} className="text-[#a47b32]" />
                                  {lot.grade}
                                </p>
                              )}
                            </div>

                            <div className="mt-3 rounded-xl bg-[#f5f2e8] p-2.5 text-xs">
                              {lot.status === "sold" ? (
                                <div className="space-y-1 text-[#203d2e]">
                                  <div className="flex items-center justify-between font-bold">
                                    <span>Winner: {lot.winner_username}</span>
                                    <span className="text-[#315d3d]">
                                      ₹{lot.winning_bid}/kg
                                    </span>
                                  </div>
                                  <p className="text-[11px] font-semibold text-[#7b5b1e]">
                                    {lot.payment_status_display || "Pending Payment"}
                                  </p>
                                </div>
                              ) : lot.status === "unsold" ? (
                                <span className="text-gray-600">
                                  Auction closed with no bids
                                </span>
                              ) : lot.bid_count > 0 ? (
                                <span className="font-bold text-[#315d3d]">
                                  {lot.bid_count} bid(s) • Highest ₹{lot.highest_bid}/kg
                                </span>
                              ) : (
                                <span className="text-gray-500">No bids received yet</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2 border-t border-[#e5dfcf] bg-[#faf8f2] p-4">
                          <button
                            type="button"
                            onClick={() =>
                              setAuctionModal({ lotId: lot.id, lot, focusBid: false })
                            }
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#315d3d] bg-white px-3 py-2 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                          >
                            <Gavel size={14} /> Bids ({lot.bid_count || 0})
                          </button>

                          {isPending && (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingLot(lot)}
                                className="flex items-center justify-center gap-1 rounded-xl bg-[#315d3d] px-3 py-2 text-xs font-bold text-white hover:bg-[#244a30]"
                              >
                                <Pencil size={14} /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteLot(lot)}
                                className="flex items-center justify-center gap-1 rounded-xl bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700"
                              >
                                <Trash2 size={14} /> Delete
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Farmer Auction Results */}
            <section className="mt-10 rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Trophy size={20} className="text-[#a47b32]" />
                  <h2 className="text-xl font-bold text-[#203d2e]">
                    Auction Results ({completedFarmerAuctions.length})
                  </h2>
                </div>
                <span className="text-xs text-gray-500">
                  Completed auctions, winning buyers, and payment status
                </span>
              </div>

              {completedFarmerAuctions.length === 0 ? (
                <p className="rounded-2xl bg-[#f5f2e8] p-6 text-center text-sm text-gray-500">
                  No completed auctions yet. Completed auctions will appear here once an approved lot reaches its closing time.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#e5dfcf] text-xs uppercase text-gray-500">
                        <th className="py-3 pr-4">Cardamom Lot</th>
                        <th className="py-3 pr-4">Winning Buyer</th>
                        <th className="py-3 pr-4">Final Bid</th>
                        <th className="py-3 pr-4">Auction Status</th>
                        <th className="py-3 pr-4">Payment Status</th>
                        <th className="py-3">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0ebe0]">
                      {completedFarmerAuctions.map((lot) => (
                        <tr key={lot.id}>
                          <td className="py-3 pr-4">
                            <p className="font-semibold text-[#203d2e]">
                              {lot.lot_name}
                            </p>
                            <p className="text-xs text-gray-500">
                              {lot.quantity} kg • {lot.location || "Unspecified"}
                            </p>
                          </td>
                          <td className="py-3 pr-4">
                            {lot.winner_username ? (
                              <div>
                                <p className="font-bold text-[#203d2e]">
                                  {lot.winner_username}
                                </p>
                                {(lot.winner_email || lot.winner_phone) && (
                                  <p className="text-xs text-gray-500">
                                    {lot.winner_phone || lot.winner_email}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-gray-500">No bids placed</span>
                            )}
                          </td>
                          <td className="py-3 pr-4">
                            {lot.winning_bid ? (
                              <div>
                                <p className="font-bold text-[#315d3d]">
                                  ₹{lot.winning_bid}/kg
                                </p>
                                <p className="text-xs text-gray-500">
                                  Total: ₹
                                  {Number(
                                    lot.total_winning_amount ||
                                      Number(lot.winning_bid) * Number(lot.quantity)
                                  ).toLocaleString("en-IN")}
                                </p>
                              </div>
                            ) : (
                              <span className="text-xs text-gray-500">—</span>
                            )}
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${
                                lot.status === "sold"
                                  ? "bg-emerald-100 text-emerald-900"
                                  : "bg-gray-200 text-gray-700"
                              }`}
                            >
                              {lot.status === "unsold" ? "Closed (No Bids)" : "Sold"}
                            </span>
                          </td>
                          <td className="py-3 pr-4">
                            {lot.status === "sold" ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#dfbd70] px-2.5 py-0.5 text-xs font-bold text-[#203d2e]">
                                <CreditCard size={11} />
                                {lot.payment_status_display || "Pending Payment"}
                              </span>
                            ) : (
                              <span className="text-xs text-gray-500">N/A</span>
                            )}
                          </td>
                          <td className="py-3">
                            <button
                              type="button"
                              onClick={() =>
                                setAuctionModal({ lotId: lot.id, lot, focusBid: false })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-[#315d3d] px-3 py-1 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                            >
                              <Eye size={12} /> View Result
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        ) : (
          <>
            {/* Buyer Stats */}
            <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-gray-500">
                  <span className="text-sm font-medium">Available Lots</span>
                  <ShoppingBag size={20} className="text-[#315d3d]" />
                </div>
                <p className="mt-2 text-3xl font-bold text-[#203d2e]">
                  {approvedLots.length}
                </p>
              </div>
              <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-gray-500">
                  <span className="text-sm font-medium">Total Bids Placed</span>
                  <Gavel size={20} className="text-[#a47b32]" />
                </div>
                <p className="mt-2 text-3xl font-bold text-[#203d2e]">
                  {myBids.length}
                </p>
              </div>
              <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-gray-500">
                  <span className="text-sm font-medium">Leading Active</span>
                  <TrendingUp size={20} className="text-[#315d3d]" />
                </div>
                <p className="mt-2 text-3xl font-bold text-[#315d3d]">
                  {leadingBidsCount}
                </p>
              </div>
              <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-gray-500">
                  <span className="text-sm font-medium">Outbid Active</span>
                  <AlertCircle size={20} className="text-amber-600" />
                </div>
                <p className="mt-2 text-3xl font-bold text-amber-700">
                  {outbidBidsCount}
                </p>
              </div>
              <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-gray-500">
                  <span className="text-sm font-medium">Auctions Won</span>
                  <Trophy size={20} className="text-[#a47b32]" />
                </div>
                <p className="mt-2 text-3xl font-bold text-[#315d3d]">
                  {buyerResults.won_auctions.length}
                </p>
              </div>
            </section>

            {/* Buyer Quick Tools */}
            <section className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              <DashboardCard
                icon={ShoppingBag}
                title="Browse & Filter Lots"
                text="Search approved cardamom lots by name, farmer, grade, location, and price."
                onClick={() => navigate("/browse-lots")}
              />
              <DashboardCard
                icon={Gavel}
                title="My Auction Bids"
                text="View all placed bids, leading/outbid status, and open lot auctions."
                onClick={() => navigate("/my-bids")}
              />
              <DashboardCard
                icon={LineChart}
                title="Price Prediction"
                text="Check statistical price benchmarks from historical DB records."
                onClick={() => navigate("/price-prediction")}
              />
              <DashboardCard
                icon={ScanLine}
                title="AI Cardamom Grading"
                text="Test cardamom image quality metrics (Demo Heuristic Analyzer)."
                onClick={() => navigate("/ai-grading")}
              />
            </section>

            {/* Recent Auction Activity */}
            <section className="mt-10 rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity size={20} className="text-[#315d3d]" />
                  <h2 className="text-xl font-bold text-[#203d2e]">
                    Recent Auction Activity
                  </h2>
                </div>
                <Link
                  to="/browse-lots"
                  className="text-xs font-bold text-[#315d3d] hover:underline"
                >
                  Explore All Lots →
                </Link>
              </div>

              {auctionActivity.length === 0 ? (
                <p className="rounded-2xl bg-[#f5f2e8] p-5 text-center text-sm text-gray-500">
                  No recent auction bids recorded yet. Place the opening bid on any approved lot below!
                </p>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {auctionActivity.slice(0, 6).map((act) => (
                    <div
                      key={act.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[#e5dfcf] bg-[#faf8f2] px-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-[#203d2e]">
                            {act.lot_name}
                          </p>
                          {act.is_my_bid && (
                            <span className="rounded-full bg-[#e9f0e7] px-2 py-0.5 text-[10px] font-bold text-[#315d3d]">
                              Your Bid
                            </span>
                          )}
                          {act.is_highest_bid && (
                            <span className="rounded-full bg-[#dfbd70] px-2 py-0.5 text-[10px] font-bold text-[#203d2e]">
                              Highest
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-gray-500">
                          {act.buyer_username} bid{" "}
                          <span className="font-bold text-[#315d3d]">
                            ₹{act.amount}/kg
                          </span>{" "}
                          • {new Date(act.created_at).toLocaleString()}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setAuctionModal({
                            lotId: act.lot,
                            lot: null,
                            focusBid: false,
                          })
                        }
                        className="shrink-0 rounded-xl border border-[#315d3d] bg-white px-3 py-1.5 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                      >
                        View Auction
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Approved Cardamom Lots */}
            <section className="mt-10">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold text-[#203d2e]">
                    Approved Cardamom Lots
                  </h2>
                  <p className="text-sm text-gray-600">
                    Inspect verified cardamom lots and place bids in active auctions.
                  </p>
                </div>
                <Link
                  to="/browse-lots"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#315d3d] bg-white px-4 py-2 text-sm font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                >
                  Search &amp; Filter Lots <ArrowRight size={15} />
                </Link>
              </div>

              {approvedLots.length === 0 ? (
                <div className="rounded-3xl border border-[#e5dfcf] bg-white p-10 text-center text-gray-500">
                  <Leaf size={40} className="mx-auto mb-3 text-[#315d3d]" />
                  No approved cardamom lots are available right now.
                </div>
              ) : (
                <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {approvedLots.map((lot) => {
                    const imgSrc = resolveMediaUrl(lot.image);
                    return (
                      <div
                        key={lot.id}
                        className="flex flex-col justify-between overflow-hidden rounded-3xl border border-[#e5dfcf] bg-white shadow-sm"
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
                                <Leaf size={36} />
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
                                {lot.user_bid_status === "leading" ? "Leading" : "Outbid"}
                              </span>
                            )}
                          </div>

                          <div className="p-5">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <h3 className="text-lg font-bold text-[#203d2e]">
                                  {lot.lot_name}
                                </h3>
                                <p className="text-xs text-gray-500">
                                  Farmer: {lot.farmer_username || `#${lot.farmer}`}
                                </p>
                              </div>
                              <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-bold text-green-800">
                                Approved
                              </span>
                            </div>

                            {lot.auction_end_time && (
                              <div className="mt-2.5">
                                <CountdownTimer
                                  endTime={lot.auction_end_time}
                                  onExpire={loadDashboardData}
                                  compact
                                />
                              </div>
                            )}

                            <div className="mt-3 space-y-1.5 text-sm text-gray-600">
                              <p className="flex justify-between">
                                <span>Quantity</span>
                                <span className="font-semibold text-[#203d2e]">
                                  {lot.quantity} kg
                                </span>
                              </p>
                              <p className="flex justify-between">
                                <span>Location</span>
                                <span className="font-semibold text-[#203d2e]">
                                  {lot.location || "Not specified"}
                                </span>
                              </p>
                              <p className="flex justify-between">
                                <span>Grade</span>
                                <span className="font-semibold text-[#203d2e]">
                                  {lot.grade || "Ungraded"}
                                </span>
                              </p>
                              <p className="flex justify-between">
                                <span>Expected Price</span>
                                <span className="font-bold text-[#203d2e]">
                                  ₹{lot.price_per_kg}/kg
                                </span>
                              </p>
                            </div>

                            <div className="mt-3 rounded-xl bg-[#f5f2e8] p-2.5 text-xs">
                              {lot.highest_bid ? (
                                <div className="flex justify-between font-bold text-[#315d3d]">
                                  <span>Current Highest ({lot.bid_count})</span>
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
                              setAuctionModal({ lotId: lot.id, lot, focusBid: false })
                            }
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#315d3d] bg-white py-2.5 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                          >
                            <Eye size={14} /> View Details
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setAuctionModal({ lotId: lot.id, lot, focusBid: true })
                            }
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#315d3d] py-2.5 text-xs font-bold text-white hover:bg-[#244a30]"
                          >
                            <Gavel size={14} /> Place Bid
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Auctions Won by Buyer */}
            <section className="mt-10 rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Trophy size={20} className="text-[#a47b32]" />
                  <h2 className="text-xl font-bold text-[#203d2e]">
                    Auctions Won ({buyerResults.won_auctions.length})
                  </h2>
                </div>
                <span className="text-xs text-gray-500">
                  Lots where your bid won — payment status tracked below
                </span>
              </div>

              {buyerResults.won_auctions.length === 0 ? (
                <p className="rounded-2xl bg-[#f5f2e8] p-6 text-center text-sm text-gray-500">
                  You have not won any completed auctions yet.
                </p>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {buyerResults.won_auctions.map((lot) => {
                    const imgSrc = resolveMediaUrl(lot.image);
                    return (
                      <div
                        key={lot.id}
                        className="flex flex-col justify-between gap-4 rounded-2xl border border-emerald-200 bg-[#f6faf5] p-4 sm:flex-row sm:items-center"
                      >
                        <div className="flex items-center gap-4">
                          <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-[#eae6d8]">
                            {imgSrc ? (
                              <img
                                src={imgSrc}
                                alt={lot.lot_name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center text-[#315d3d]/50">
                                <Leaf size={24} />
                              </div>
                            )}
                          </div>
                          <div>
                            <h3 className="font-bold text-[#203d2e]">
                              {lot.lot_name}
                            </h3>
                            <p className="text-xs text-gray-500">
                              Farmer: {lot.farmer_username} • {lot.quantity} kg •{" "}
                              {lot.grade || "Ungraded"}
                            </p>
                            <p className="mt-1 text-sm font-bold text-[#315d3d]">
                              Winning Bid: ₹{lot.winning_bid}/kg
                            </p>
                            <p className="text-xs font-semibold text-[#203d2e]">
                              Total Payable: ₹
                              {Number(
                                lot.total_winning_amount ||
                                  Number(lot.winning_bid) * Number(lot.quantity)
                              ).toLocaleString("en-IN")}
                            </p>
                            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#dfbd70] px-2.5 py-0.5 text-[11px] font-bold text-[#203d2e]">
                              <CreditCard size={11} />
                              {lot.payment_status_display || "Pending Payment"}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setAuctionModal({ lotId: lot.id, lot, focusBid: false })
                          }
                          className="shrink-0 rounded-xl border border-[#315d3d] bg-white px-3.5 py-2 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                        >
                          View Details
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Unsuccessful Auction Results */}
            <section className="mt-8 rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-bold text-[#203d2e]">
                  Unsuccessful Auction Results (
                  {buyerResults.unsuccessful_auctions.length})
                </h2>
                <span className="text-xs text-gray-500">
                  Completed auctions where you placed a bid but another buyer won
                </span>
              </div>

              {buyerResults.unsuccessful_auctions.length === 0 ? (
                <p className="rounded-2xl bg-[#f5f2e8] p-6 text-center text-sm text-gray-500">
                  No unsuccessful completed auctions.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#e5dfcf] text-xs uppercase text-gray-500">
                        <th className="py-3 pr-4">Cardamom Lot</th>
                        <th className="py-3 pr-4">Your Highest Bid</th>
                        <th className="py-3 pr-4">Final Winning Bid</th>
                        <th className="py-3 pr-4">Winner</th>
                        <th className="py-3">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0ebe0]">
                      {buyerResults.unsuccessful_auctions.map((lot) => (
                        <tr key={lot.id}>
                          <td className="py-3 pr-4">
                            <p className="font-semibold text-[#203d2e]">
                              {lot.lot_name}
                            </p>
                            <p className="text-xs text-gray-500">
                              {lot.quantity} kg • {lot.location || "Unspecified"}
                            </p>
                          </td>
                          <td className="py-3 pr-4 font-semibold text-gray-700">
                            ₹{lot.user_highest_bid || "—"}/kg
                          </td>
                          <td className="py-3 pr-4 font-bold text-[#315d3d]">
                            {lot.winning_bid ? `₹${lot.winning_bid}/kg` : "—"}
                          </td>
                          <td className="py-3 pr-4">
                            <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700">
                              {lot.winner_username
                                ? `Won by ${lot.winner_username}`
                                : "Unsold"}
                            </span>
                          </td>
                          <td className="py-3">
                            <button
                              type="button"
                              onClick={() =>
                                setAuctionModal({ lotId: lot.id, lot, focusBid: false })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-[#315d3d] px-3 py-1 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                            >
                              <Eye size={12} /> View Result
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Buyer's Recent Bids */}
            <section className="mt-10 rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-bold text-[#203d2e]">
                  My Auction Bids ({myBids.length})
                </h2>
                <Link
                  to="/my-bids"
                  className="text-xs font-bold text-[#315d3d] hover:underline"
                >
                  Open Full Bid History →
                </Link>
              </div>
              {myBids.length === 0 ? (
                <p className="rounded-2xl bg-[#f5f2e8] p-6 text-center text-sm text-gray-500">
                  You haven&apos;t placed any bids yet. Select &ldquo;Place Bid&rdquo; on any approved lot above.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#e5dfcf] text-xs uppercase text-gray-500">
                        <th className="py-3 pr-4">Lot Details</th>
                        <th className="py-3 pr-4">Your Bid</th>
                        <th className="py-3 pr-4">Current / Final Highest</th>
                        <th className="py-3 pr-4">Status</th>
                        <th className="py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0ebe0]">
                      {myBids.slice(0, 8).map((bid) => {
                        const statusLabel =
                          bid.bid_status === "won"
                            ? "Won"
                            : bid.bid_status === "lost"
                            ? "Unsuccessful"
                            : bid.bid_status === "leading"
                            ? "Leading"
                            : bid.bid_status === "superseded"
                            ? "Superseded"
                            : "Outbid";
                        return (
                          <tr key={bid.id}>
                            <td className="py-3 pr-4">
                              <p className="font-semibold text-[#203d2e]">
                                {bid.lot_name}
                              </p>
                              <p className="text-xs text-gray-500">
                                {bid.lot_quantity} kg •{" "}
                                {bid.lot_location || "Unspecified"} •{" "}
                                {bid.lot_grade || "Ungraded"}
                              </p>
                            </td>
                            <td className="py-3 pr-4 font-bold">₹{bid.amount}/kg</td>
                            <td className="py-3 pr-4 font-bold text-[#315d3d]">
                              ₹{bid.highest_bid}/kg
                            </td>
                            <td className="py-3 pr-4">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                  bid.bid_status === "won"
                                    ? "bg-emerald-100 text-emerald-900"
                                    : bid.bid_status === "leading"
                                    ? "bg-green-100 text-green-800"
                                    : bid.bid_status === "lost"
                                    ? "bg-red-100 text-red-700"
                                    : bid.bid_status === "superseded"
                                    ? "bg-gray-100 text-gray-700"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {statusLabel}
                              </span>
                            </td>
                            <td className="py-3">
                              <button
                                type="button"
                                onClick={() =>
                                  setAuctionModal({
                                    lotId: bid.lot,
                                    lot: null,
                                    focusBid:
                                      bid.bid_status === "outbid" &&
                                      bid.lot_status === "approved",
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-[#315d3d] px-3 py-1 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                              >
                                <Gavel size={12} /> View Auction
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {editingLot && (
        <EditLotModal
          lot={editingLot}
          onClose={() => setEditingLot(null)}
          onSaved={(msg) => {
            setEditingLot(null);
            setFeedback({ type: "success", text: msg });
            loadDashboardData();
          }}
        />
      )}

      {auctionModal && (
        <LotAuctionModal
          lotId={auctionModal.lotId}
          initialLot={auctionModal.lot}
          currentUser={user}
          focusBid={auctionModal.focusBid}
          onClose={() => setAuctionModal(null)}
          onBidPlaced={loadDashboardData}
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
                onClick={handleDeletePendingLot}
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

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/admin-dashboard" element={<AdminDashboard />} />
        <Route path="/add-lot" element={<AddLot />} />
        <Route path="/my-lots" element={<MyLots />} />
        <Route path="/browse-lots" element={<BrowseLots />} />
        <Route path="/my-bids" element={<MyBids />} />
        <Route path="/ai-grading" element={<AIGrading />} />
        <Route path="/price-prediction" element={<PricePrediction />} />
        <Route path="/dryers" element={<DryerManagement />} />
        <Route path="/register-dryer" element={<RegisterDryer />} />
        <Route path="/available-dryers" element={<AvailableDryers />} />
        <Route path="/book-dryer" element={<BookDryer />} />
        <Route path="/admin-dryers" element={<AdminDryerManagement />} />
        <Route path="/buyer-payments" element={<BuyerPayments />} />
        <Route path="/farmer-payments" element={<FarmerPayments />} />
        <Route path="/admin-payments" element={<AdminPayments />} />
        <Route path="/notifications" element={<NotificationCenter />} />
      </Routes>
    </BrowserRouter>
  );
}
