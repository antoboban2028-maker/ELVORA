import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  Check,
  CheckCheck,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
} from "lucide-react";
import Navbar from "./Navbar";
import { NotificationCategoryBadge } from "./NotificationDropdown";
import {
  broadcastNotificationUpdate,
  formatNotificationTime,
} from "./notificationUtils";
import {
  apiFetch,
  clearAuthTokens,
  extractErrorMessage,
  parseJsonSafe,
} from "./api";

const READ_TABS = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "read", label: "Read" },
];

const TARGET_LABELS = {
  "/my-lots": "Open My Lots",
  "/browse-lots": "Open Browse Lots",
  "/my-bids": "Open My Bids",
  "/buyer-payments": "Open Buyer Payments",
  "/farmer-payments": "Open Farmer Payments",
  "/admin-payments": "Open Admin Payments",
  "/admin-dashboard": "Open Admin Panel",
  "/admin-dryers": "Open Admin Dryers",
  "/dryers": "Open Dryer Management",
  "/available-dryers": "Open Available Dryers",
};

export default function NotificationCenter() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);

  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busyId, setBusyId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);

  const loadData = useCallback(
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
          throw new Error("Unable to verify authenticated session.");
        }
        const profile = await profileRes.json();
        setUser(profile);

        const params = new URLSearchParams();
        if (categoryFilter !== "all") params.set("category", categoryFilter);
        if (statusFilter !== "all") params.set("status", statusFilter);

        const url = params.toString()
          ? `/api/notifications/?${params.toString()}`
          : "/api/notifications/";

        const notifRes = await apiFetch(url);
        if (notifRes.status === 401) {
          clearAuthTokens();
          navigate("/login");
          return;
        }
        const notifData = await parseJsonSafe(notifRes);
        if (!notifRes.ok) {
          throw new Error(
            extractErrorMessage(notifData, "Failed to load notifications.")
          );
        }

        setData(notifData);
        setError("");
        if (typeof notifData.unread_count === "number") {
          broadcastNotificationUpdate(notifData.unread_count);
        }
      } catch (err) {
        setError(err.message || "Unable to load notifications.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [categoryFilter, navigate, statusFilter]
  );

  useEffect(() => {
    if (!localStorage.getItem("access_token")) {
      navigate("/login");
      return;
    }
    void (async () => {
      await loadData(false);
    })();
  }, [loadData, navigate]);

  const handleMarkRead = async (notif) => {
    if (notif.is_read) return true;
    setBusyId(notif.id);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/notifications/${notif.id}/read/`, {
        method: "POST",
      });
      const resData = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          extractErrorMessage(resData, "Unable to mark notification as read.")
        );
      }
      broadcastNotificationUpdate(resData.unread_count);
      setFeedback({ type: "success", text: "Notification marked as read." });
      await loadData(false);
      return true;
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    setFeedback(null);
    try {
      const res = await apiFetch("/api/notifications/read-all/", {
        method: "POST",
        body: JSON.stringify({
          category: categoryFilter,
        }),
      });
      const resData = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          extractErrorMessage(resData, "Unable to mark notifications as read.")
        );
      }
      broadcastNotificationUpdate(resData.unread_count);
      setFeedback({ type: "success", text: resData.message });
      await loadData(false);
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDelete = async (notif) => {
    setBusyId(notif.id);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/notifications/${notif.id}/delete/`, {
        method: "DELETE",
      });
      const resData = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          extractErrorMessage(resData, "Unable to delete notification.")
        );
      }
      broadcastNotificationUpdate(resData.unread_count);
      setFeedback({ type: "success", text: "Notification deleted." });
      await loadData(false);
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleNavigateNotification = async (notif) => {
    if (!notif.is_read) {
      try {
        const res = await apiFetch(`/api/notifications/${notif.id}/read/`, {
          method: "POST",
        });
        const resData = await parseJsonSafe(res);
        if (res.ok && typeof resData.unread_count === "number") {
          broadcastNotificationUpdate(resData.unread_count);
        }
      } catch {
        // Navigate even if read sync fails
      }
    }

    if (notif.target_url && notif.target_url.startsWith("/")) {
      navigate(notif.target_url);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f5f2e8] text-[#315d3d]">
        <Loader2 className="h-9 w-9 animate-spin" />
        <p className="font-semibold">Loading Notification Center...</p>
      </div>
    );
  }

  const notifications = data?.notifications || [];
  const unreadCount = data?.unread_count ?? 0;
  const totalCount = data?.total_count ?? 0;
  const categoryCounts = data?.category_counts || {};
  const backRoute = user?.role === "admin" ? "/admin-dashboard" : "/dashboard";

  const categoryTabs = [
    { id: "all", label: "All Categories", count: totalCount },
    { id: "lot", label: "Lots", count: categoryCounts.lot || 0 },
    { id: "auction", label: "Auctions", count: categoryCounts.auction || 0 },
    { id: "payment", label: "Payments", count: categoryCounts.payment || 0 },
    { id: "dryer", label: "Dryers", count: categoryCounts.dryer || 0 },
  ];

  if (user?.role === "admin" || (categoryCounts.admin || 0) > 0) {
    categoryTabs.push({
      id: "admin",
      label: "Admin Actions",
      count: categoryCounts.admin || 0,
    });
  }

  const hasFilters = categoryFilter !== "all" || statusFilter !== "all";

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role={user?.role} />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Link
            to={backRoute}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#315d3d] hover:underline"
          >
            <ArrowLeft size={17} /> Back to Dashboard
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-2 rounded-xl bg-[#315d3d] px-4 py-2 text-xs font-bold text-white hover:bg-[#244a30] disabled:opacity-60"
              >
                <CheckCheck size={14} />
                {markingAll ? "Updating..." : "Mark All as Read"}
              </button>
            )}

            <button
              type="button"
              disabled={refreshing}
              onClick={() => loadData(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#e5dfcf] bg-white px-4 py-2 text-xs font-bold text-[#203d2e] hover:bg-[#faf8f2] disabled:opacity-60"
            >
              <RefreshCw
                size={14}
                className={refreshing ? "animate-spin" : ""}
              />
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2.5 text-2xl font-bold text-[#203d2e] sm:text-3xl">
              <Bell className="text-[#315d3d]" size={28} />
              Notification Center
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Real-time alerts across lots, auctions, payments, and dryer bookings. Click any notification to jump directly to its page.
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs font-semibold">
            <span className="rounded-xl border border-[#e5dfcf] bg-white px-3.5 py-2 text-[#203d2e]">
              Total: <strong>{totalCount}</strong>
            </span>
            <span className="rounded-xl border border-[#315d3d]/20 bg-[#e9f0e7] px-3.5 py-2 text-[#203d2e]">
              Unread: <strong>{unreadCount}</strong>
            </span>
          </div>
        </div>

        {feedback && (
          <div
            className={`mb-5 rounded-2xl border p-4 text-sm font-semibold ${
              feedback.type === "success"
                ? "border-emerald-200 bg-[#e9f0e7] text-[#203d2e]"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {error && (
          <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {/* Filter Bar */}
        <section className="mb-6 space-y-3 rounded-3xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {READ_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-xl px-4 py-1.5 text-xs font-bold transition ${
                    statusFilter === tab.id
                      ? "bg-[#203d2e] text-white"
                      : "bg-[#faf8f2] text-[#233d2e] hover:bg-[#e9f0e7]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter("all");
                  setStatusFilter("all");
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#315d3d] hover:underline"
              >
                <RotateCcw size={13} />
                Reset Filters
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2 border-t border-[#f0ebe0] pt-3">
            {categoryTabs.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  categoryFilter === cat.id
                    ? "border-[#315d3d] bg-[#315d3d] text-white"
                    : "border-[#e5dfcf] bg-[#faf8f2] text-[#233d2e] hover:bg-[#e9f0e7]"
                }`}
              >
                <span>{cat.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    categoryFilter === cat.id
                      ? "bg-white/20 text-white"
                      : "bg-[#e5dfcf] text-[#203d2e]"
                  }`}
                >
                  {cat.count}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Notifications List */}
        {notifications.length === 0 ? (
          <section className="rounded-3xl border border-[#e5dfcf] bg-white p-12 text-center shadow-sm">
            <Bell className="mx-auto mb-3 h-12 w-12 text-[#315d3d]/40" />
            <h2 className="text-lg font-bold text-[#203d2e]">
              {hasFilters
                ? "No notifications match your filters"
                : "You have no notifications yet"}
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              {hasFilters
                ? "Try switching read status or clearing your category filter."
                : "Lot updates, auction bids, payment verifications, and dryer bookings will appear here."}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter("all");
                  setStatusFilter("all");
                }}
                className="mt-4 rounded-xl bg-[#315d3d] px-5 py-2 text-xs font-bold text-white hover:bg-[#244a30]"
              >
                Show All Notifications
              </button>
            )}
          </section>
        ) : (
          <div className="space-y-3">
            {notifications.map((notif) => {
              const targetLabel =
                TARGET_LABELS[notif.target_url] ||
                (notif.target_url ? "View Details" : "");
              const busy = busyId === notif.id;

              return (
                <article
                  key={notif.id}
                  onClick={() => handleNavigateNotification(notif)}
                  className={`group cursor-pointer rounded-2xl border p-5 shadow-sm transition hover:border-[#315d3d]/50 ${
                    notif.is_read
                      ? "border-[#e5dfcf] bg-white"
                      : "border-[#315d3d]/40 border-l-4 border-l-[#315d3d] bg-[#e9f0e7]/35"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {!notif.is_read && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#315d3d] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                            Unread
                          </span>
                        )}
                        <NotificationCategoryBadge
                          category={notif.category}
                          label={notif.category_display}
                        />
                        <span
                          title={new Date(notif.created_at).toLocaleString()}
                          className="text-xs font-medium text-gray-500"
                        >
                          {new Date(notif.created_at).toLocaleString(undefined, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}{" "}
                          • {formatNotificationTime(notif.created_at)}
                        </span>
                      </div>

                      <h3 className="mt-2 text-base font-bold text-[#203d2e] group-hover:text-[#315d3d]">
                        {notif.title}
                      </h3>
                      <p className="mt-1 text-sm text-gray-700">
                        {notif.message}
                      </p>

                      {targetLabel && (
                        <span className="mt-2.5 inline-flex items-center gap-1 text-xs font-bold text-[#315d3d]">
                          {targetLabel}
                          <ArrowUpRight size={13} />
                        </span>
                      )}
                    </div>

                    <div
                      className="flex items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {!notif.is_read && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleMarkRead(notif)}
                          title="Mark as read"
                          className="inline-flex items-center gap-1 rounded-xl border border-[#315d3d]/25 bg-white px-3 py-1.5 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7] disabled:opacity-50"
                        >
                          <Check size={13} />
                          Mark Read
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(notif)}
                        title="Delete notification"
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 size={13} />
                        Delete
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
