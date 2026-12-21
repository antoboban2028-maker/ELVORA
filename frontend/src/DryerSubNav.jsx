import { Link, useLocation } from "react-router-dom";
import { CalendarPlus, Flame, PlusCircle, Search } from "lucide-react";

const DRYER_BADGE_MAP = {
  approved: "bg-green-100 text-green-800",
  rejected: "bg-red-100 text-red-700",
  pending: "bg-yellow-100 text-yellow-800",
};

const BOOKING_BADGE_MAP = {
  approved: "bg-green-100 text-green-800",
  completed: "bg-emerald-100 text-emerald-900",
  rejected: "bg-red-100 text-red-700",
  cancelled: "bg-gray-200 text-gray-700",
  pending: "bg-yellow-100 text-yellow-800",
};

export function DryerStatusBadge({ status, label }) {
  const cls = DRYER_BADGE_MAP[status] || "bg-gray-100 text-gray-700";
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${cls}`}>
      {label || status}
    </span>
  );
}

export function BookingStatusBadge({ status, label }) {
  const cls = BOOKING_BADGE_MAP[status] || "bg-gray-100 text-gray-700";
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${cls}`}>
      {label || status}
    </span>
  );
}

const FARMER_DRYER_TABS = [
  { to: "/dryers", label: "Dryer Management", icon: Flame },
  { to: "/available-dryers", label: "Available Dryers", icon: Search },
  { to: "/register-dryer", label: "Register Dryer", icon: PlusCircle },
  { to: "/book-dryer", label: "Book Dryer", icon: CalendarPlus },
];

export default function DryerSubNav() {
  const location = useLocation();

  return (
    <div className="mb-6 flex flex-wrap items-center gap-2 rounded-2xl border border-[#e5dfcf] bg-white p-2 shadow-sm">
      {FARMER_DRYER_TABS.map(({ to, label, icon: Icon }) => {
        const active = location.pathname === to;
        return (
          <Link
            key={to}
            to={to}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
              active
                ? "bg-[#315d3d] text-white shadow-sm"
                : "text-[#233d2e] hover:bg-[#e9f0e7]"
            }`}
          >
            <Icon size={15} />
            {label}
          </Link>
        );
      })}
    </div>
  );
}
