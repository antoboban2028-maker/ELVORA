import {
  Bell,
  CreditCard,
  Flame,
  Gavel,
  Package,
  ShieldAlert,
} from "lucide-react";

export const NOTIFICATION_CATEGORY_META = {
  lot: {
    label: "Lots",
    cls: "bg-[#e9f0e7] text-[#203d2e]",
    Icon: Package,
  },
  auction: {
    label: "Auctions",
    cls: "bg-amber-100 text-amber-900",
    Icon: Gavel,
  },
  payment: {
    label: "Payments",
    cls: "bg-emerald-100 text-emerald-900",
    Icon: CreditCard,
  },
  dryer: {
    label: "Dryers",
    cls: "bg-sky-100 text-sky-900",
    Icon: Flame,
  },
  admin: {
    label: "Admin Actions",
    cls: "bg-[#dfbd70]/35 text-[#203d2e]",
    Icon: ShieldAlert,
  },
  default: {
    label: "General",
    cls: "bg-gray-100 text-gray-700",
    Icon: Bell,
  },
};

export function formatNotificationTime(isoString) {
  if (!isoString) return "";
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return "";
  const diffSec = Math.floor((Date.now() - dt.getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return dt.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function broadcastNotificationUpdate(unreadCount) {
  window.dispatchEvent(
    new CustomEvent("elvora:notifications-updated", {
      detail: { unreadCount },
    })
  );
}
