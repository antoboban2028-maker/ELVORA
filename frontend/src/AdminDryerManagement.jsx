import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import Navbar from "./Navbar";
import AdminDryerSection from "./AdminDryerSection";
import {
  apiFetch,
  clearAuthTokens,
  extractErrorMessage,
  parseJsonSafe,
} from "./api";

export default function AdminDryerManagement() {
  const [dryers, setDryers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const navigate = useNavigate();

  const loadDryers = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      try {
        const profileRes = await apiFetch("/api/accounts/profile/");
        if (profileRes.status === 401) {
          clearAuthTokens();
          navigate("/login");
          return;
        }
        if (!profileRes.ok) {
          throw new Error("Unable to verify administrator account.");
        }
        const profile = await profileRes.json();
        if (profile.role !== "admin") {
          navigate("/dashboard");
          return;
        }

        const dryersRes = await apiFetch("/api/dryers/admin/all/");
        const data = await parseJsonSafe(dryersRes);
        if (!dryersRes.ok) {
          throw new Error(
            extractErrorMessage(data, "Unable to load registered dryers.")
          );
        }
        setDryers(Array.isArray(data) ? data : []);
        setError("");
      } catch (err) {
        setError(err.message || "Failed to load admin dryer records.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [navigate]
  );

  useEffect(() => {
    if (!localStorage.getItem("access_token")) {
      navigate("/login");
      return;
    }
    void (async () => {
      await loadDryers(false);
    })();
  }, [loadDryers, navigate]);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f5f2e8] text-[#315d3d]">
        <Loader2 className="h-9 w-9 animate-spin" />
        <p className="font-semibold">Loading Admin Dryer Management...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role="admin" />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <Link
            to="/admin-dashboard"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#315d3d] hover:underline"
          >
            <ArrowLeft size={17} /> Back to Admin Panel
          </Link>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadDryers(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#203d2e] px-4 py-2 text-xs font-bold text-white hover:bg-[#315d3d] disabled:opacity-60"
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Refreshing..." : "Refresh Dryers"}
          </button>
        </div>

        <div className="mb-6 rounded-3xl bg-[#203d2e] p-6 text-white shadow-sm sm:p-7">
          <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#dfbd70]">
            <ShieldCheck size={16} />
            Administrator Dryer Controls
          </div>
          <h1 className="text-2xl font-bold sm:text-3xl">
            Registered Cardamom Dryers
          </h1>
          <p className="mt-1 text-sm text-white/80">
            Verify dryer registrations, approve listings for farmers, or edit and delete dryer records.
          </p>
        </div>

        {error && (
          <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {feedback && (
          <div
            className={`mb-6 flex items-center justify-between rounded-2xl border p-4 text-sm font-medium ${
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

        <div className="-mt-12">
          <AdminDryerSection
            dryers={dryers}
            onRefresh={() => loadDryers(true)}
            onFeedback={setFeedback}
          />
        </div>
      </main>
    </div>
  );
}
