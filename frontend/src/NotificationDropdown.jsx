import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Bell,
  Check,
  CheckCheck,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { apiFetch, extractErrorMessage, parseJsonSafe } from "./api";
import {
  broadcastNotificationUpdate,
  formatNotificationTime,
  NOTIFICATION_CATEGORY_META,
} from "./notificationUtils";

const POLL_INTERVAL_MS = 45000;
const MIN_FOCUS_REFETCH_MS = 20000;

export function NotificationCategoryBadge({ category, label }) {
  const cfg =
    NOTIFICATION_CATEGORY_META[category] || NOTIFICATION_CATEGORY_META.default;
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${cfg.cls}`}
    >
      <Icon size={11} />
      {label || cfg.label}
    </span>
  );
}

export default function NotificationDropdown() {
  const navigate = useNavigate();
  const containerRef = useRef(null);
  const lastPollAtRef = useRef(0);
  const unreadRef = useRef(0);
  const openRef = useRef(false);

  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    unreadRef.current = unreadCount;
  }, [unreadCount]);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const fetchLatestFive = useCallback(async (showSpinner = true) => {
    if (!localStorage.getItem("access_token")) return;
    if (showSpinner) setLoadingList(true);
    try {
      const res = await apiFetch("/api/notifications/?limit=5");
      if (res.status === 401) return;
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(extractErrorMessage(data, "Unable to load alerts."));
      }
      setItems(data.notifications || []);
      if (typeof data.unread_count === "number") {
        setUnreadCount(data.unread_count);
      }
      setError("");
      lastPollAtRef.current = Date.now();
    } catch (err) {
      setError(err.message || "Unable to fetch notifications.");
    } finally {
      setLoadingList(false);
    }
  }, []);

  const fetchUnreadCount = useCallback(async () => {
    if (!localStorage.getItem("access_token")) return;
    if (document.visibilityState === "hidden") return;

    try {
      const res = await apiFetch("/api/notifications/unread-count/");
      if (!res.ok) return;
      const data = await parseJsonSafe(res);
      lastPollAtRef.current = Date.now();
      if (typeof data.unread_count === "number") {
        const changed = data.unread_count !== unreadRef.current;
        setUnreadCount(data.unread_count);
        if (changed && openRef.current) {
          await fetchLatestFive(false);
        }
      }
    } catch {
      // Keep UI quiet on transient background poll failures
    }
  }, [fetchLatestFive]);

  useEffect(() => {
    if (!localStorage.getItem("access_token")) return;

    let cancelled = false;
    void (async () => {
      if (!cancelled) {
        await fetchUnreadCount();
      }
    })();

    const intervalId = window.setInterval(() => {
      if (!cancelled) {
        void fetchUnreadCount();
      }
    }, POLL_INTERVAL_MS);

    const handleVisibilityOrFocus = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastPollAtRef.current >= MIN_FOCUS_REFETCH_MS
      ) {
        void fetchUnreadCount();
      }
    };

    const handleSyncEvent = (event) => {
      const nextCount = event.detail?.unreadCount;
      if (typeof nextCount === "number") {
        setUnreadCount(nextCount);
      } else {
        void fetchUnreadCount();
      }
      if (openRef.current) {
        void fetchLatestFive(false);
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("elvora:notifications-updated", handleSyncEvent);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("elvora:notifications-updated", handleSyncEvent);
    };
  }, [fetchLatestFive, fetchUnreadCount]);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  const handleToggle = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      void fetchLatestFive(items.length === 0);
    }
  };

  const handleNotificationClick = async (item) => {
    if (!item.is_read) {
      try {
        const res = await apiFetch(`/api/notifications/${item.id}/read/`, {
          method: "POST",
        });
        const data = await parseJsonSafe(res);
        if (res.ok) {
          const nextCount =
            typeof data.unread_count === "number"
              ? data.unread_count
              : Math.max(0, unreadCount - 1);
          setUnreadCount(nextCount);
          setItems((prev) =>
            prev.map((row) =>
              row.id === item.id ? { ...row, is_read: true } : row
            )
          );
          broadcastNotificationUpdate(nextCount);
        }
      } catch {
        // Proceed with navigation even if mark-read request fails transiently
      }
    }

    setOpen(false);
    const destination =
      item.target_url && item.target_url.startsWith("/")
        ? item.target_url
        : "/notifications";
    navigate(destination);
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      const res = await apiFetch("/api/notifications/read-all/", {
        method: "POST",
      });
      const data = await parseJsonSafe(res);
      if (res.ok) {
        const nextCount =
          typeof data.unread_count === "number" ? data.unread_count : 0;
        setUnreadCount(nextCount);
        setItems((prev) => prev.map((row) => ({ ...row, is_read: true })));
        broadcastNotificationUpdate(nextCount);
      }
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label="Notifications"
        aria-expanded={open}
        className={`relative flex h-10 w-10 items-center justify-center rounded-xl border transition ${
          open
            ? "border-[#315d3d] bg-[#e9f0e7] text-[#203d2e]"
            : "border-[#e5dfcf] bg-[#faf8f2] text-[#233d2e] hover:bg-[#e9f0e7]"
        }`}
      >
        <Bell size={19} />
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex min-w-[20px] items-center justify-center rounded-full bg-[#315d3d] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white ring-2 ring-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[#e5dfcf] bg-white shadow-2xl sm:w-96">
          <div className="flex items-center justify-between border-b border-[#e5dfcf] bg-[#faf8f2] px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-[#203d2e]">
                Notifications
              </h3>
              <p className="text-[11px] text-gray-500">
                {unreadCount > 0
                  ? `${unreadCount} unread alert${unreadCount === 1 ? "" : "s"}`
                  : "All caught up"}
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={markingAll}
                  onClick={handleMarkAllRead}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#e9f0e7] px-2.5 py-1 text-[11px] font-bold text-[#315d3d] hover:bg-[#d8e6d5] disabled:opacity-60"
                >
                  <CheckCheck size={12} />
                  Mark all
                </button>
              )}
              <button
                type="button"
                onClick={() => fetchLatestFive(true)}
                aria-label="Refresh notifications"
                className="rounded-lg p-1.5 text-gray-500 hover:bg-[#e5dfcf]/40 hover:text-[#203d2e]"
              >
                <RefreshCw
                  size={13}
                  className={loadingList ? "animate-spin" : ""}
                />
              </button>
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-[#f0ebe0]">
            {loadingList && items.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs font-semibold text-[#315d3d]">
                <Loader2 size={16} className="animate-spin" />
                Loading latest notifications...
              </div>
            ) : error ? (
              <div className="p-4 text-center text-xs text-red-700">
                <p>{error}</p>
                <button
                  type="button"
                  onClick={() => fetchLatestFive(true)}
                  className="mt-2 font-bold text-[#315d3d] underline"
                >
                  Try again
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <Bell className="mx-auto mb-2 h-7 w-7 text-[#315d3d]/40" />
                <p className="text-xs font-semibold text-[#203d2e]">
                  No notifications yet
                </p>
                <p className="mt-0.5 text-[11px] text-gray-500">
                  Auction, payment, lot, and dryer updates will appear here.
                </p>
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNotificationClick(item)}
                  className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition hover:bg-[#faf8f2] ${
                    item.is_read ? "bg-white" : "bg-[#e9f0e7]/40"
                  }`}
                >
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      item.is_read ? "bg-gray-300" : "bg-[#315d3d]"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <NotificationCategoryBadge
                        category={item.category}
                        label={item.category_display}
                      />
                      <span className="text-[10px] font-medium text-gray-500">
                        {formatNotificationTime(item.created_at)}
                      </span>
                    </div>
                    <p
                      className={`mt-1 truncate text-xs ${
                        item.is_read
                          ? "font-semibold text-[#233d2e]"
                          : "font-bold text-[#203d2e]"
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-gray-600">
                      {item.message}
                    </p>
                  </div>
                  {item.is_read && (
                    <Check
                      size={13}
                      className="mt-1 shrink-0 text-emerald-600/60"
                    />
                  )}
                </button>
              ))
            )}
          </div>

          <div className="border-t border-[#e5dfcf] bg-[#faf8f2] px-4 py-2.5 text-center">
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="block text-xs font-bold text-[#315d3d] hover:underline"
            >
              View All Notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
