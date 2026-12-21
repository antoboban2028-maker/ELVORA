import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, CalendarPlus, Loader2 } from "lucide-react";
import Navbar from "./Navbar";
import DryerSubNav from "./DryerSubNav";
import DryerBookingForm from "./DryerBookingForm";
import {
  apiFetch,
  clearAuthTokens,
  extractErrorMessage,
  parseJsonSafe,
} from "./api";

export default function BookDryer() {
  const [user, setUser] = useState(null);
  const [dryers, setDryers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const routerLocation = useLocation();
  const initialDryerId = routerLocation.state?.dryerId || "";

  const loadData = useCallback(async () => {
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
          extractErrorMessage(data, "Unable to load approved dryers.")
        );
      }

      setDryers(Array.isArray(data) ? data : []);
      setError("");
    } catch (err) {
      setError(err.message || "Failed to load dryers.");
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
      await loadData();
    })();
  }, [loadData, navigate]);

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role={user?.role || "farmer"} />

      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <Link
          to="/dryers"
          className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-[#315d3d] hover:underline"
        >
          <ArrowLeft size={17} /> Back to Dryer Management
        </Link>

        <DryerSubNav />

        <div className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm sm:p-9">
          <div className="mb-6 flex items-center gap-3">
            <div className="rounded-2xl bg-[#e9f0e7] p-3 text-[#315d3d]">
              <CalendarPlus size={26} />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#203d2e]">
                Request Dryer Booking
              </h1>
              <p className="text-sm text-gray-500">
                Reserve drying capacity with an approved cardamom dryer operator.
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-[#315d3d]">
              <Loader2 className="h-8 w-8 animate-spin" />
              <p className="text-sm font-semibold">Loading approved dryers...</p>
            </div>
          ) : (
            <DryerBookingForm
              dryers={dryers}
              initialDryerId={initialDryerId}
              defaultContact={user?.phone || ""}
              currentUserId={user?.id ?? null}
              onSuccess={(msg) =>
                navigate("/dryers", {
                  state: { message: msg, activeTab: "my-bookings" },
                })
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}
