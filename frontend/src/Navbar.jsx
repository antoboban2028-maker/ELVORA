import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Leaf, LogOut, Menu, X } from "lucide-react";
import NotificationDropdown from "./NotificationDropdown";
import { clearAuthTokens } from "./api";

export default function Navbar({ role }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = () => {
    clearAuthTokens();
    navigate("/login");
  };

  const links =
    role === "admin"
      ? [
          { to: "/admin-dashboard", label: "Admin Panel" },
          { to: "/admin-dryers", label: "Dryer Management" },
          { to: "/admin-payments", label: "Payments" },
          { to: "/ai-grading", label: "AI Grading" },
          { to: "/price-prediction", label: "Price Prediction" },
        ]
      : role === "farmer"
      ? [
          { to: "/dashboard", label: "Dashboard" },
          { to: "/add-lot", label: "Add Lot" },
          { to: "/my-lots", label: "My Lots" },
          {
            to: "/dryers",
            label: "Dryer Management",
            matchPaths: [
              "/dryers",
              "/register-dryer",
              "/available-dryers",
              "/book-dryer",
            ],
          },
          { to: "/farmer-payments", label: "Payments" },
          { to: "/ai-grading", label: "AI Grading" },
          { to: "/price-prediction", label: "Price Prediction" },
        ]
      : [
          { to: "/dashboard", label: "Dashboard" },
          { to: "/browse-lots", label: "Browse Lots" },
          { to: "/my-bids", label: "My Bids" },
          { to: "/buyer-payments", label: "Payments" },
          { to: "/ai-grading", label: "AI Grading" },
          { to: "/price-prediction", label: "Price Prediction" },
        ];

  const isLinkActive = (item) =>
    item.matchPaths
      ? item.matchPaths.includes(location.pathname)
      : location.pathname === item.to;

  return (
    <header className="sticky top-0 z-30 border-b border-[#e5dfcf] bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6">
        <Link
          to={role === "admin" ? "/admin-dashboard" : "/dashboard"}
          className="flex items-center gap-2"
        >
          <Leaf className="h-8 w-8 text-[#315d3d]" />
          <span className="text-2xl font-bold tracking-wide text-[#203d2e]">
            ELVORA
          </span>
        </Link>

        <nav className="hidden items-center gap-1 lg:flex">
          {links.map((item) => {
            const active = isLinkActive(item);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`rounded-xl px-2.5 py-2 text-sm font-semibold transition ${
                  active
                    ? "bg-[#315d3d] text-white"
                    : "text-[#233d2e] hover:bg-[#e9f0e7]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <NotificationDropdown />

          <button
            onClick={handleLogout}
            className="hidden items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-100 sm:flex"
          >
            <LogOut size={16} />
            Logout
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation"
            className="rounded-xl border border-[#e5dfcf] p-2 text-[#203d2e] hover:bg-[#f5f2e8] lg:hidden"
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="border-t border-[#e5dfcf] bg-white px-4 py-3 lg:hidden">
          <div className="flex flex-col gap-1.5">
            {links.map((item) => {
              const active = isLinkActive(item);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMenuOpen(false)}
                  className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${
                    active
                      ? "bg-[#315d3d] text-white"
                      : "text-[#233d2e] hover:bg-[#f5f2e8]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <button
              onClick={handleLogout}
              className="mt-1 flex items-center gap-2 rounded-xl bg-red-50 px-4 py-2.5 text-left text-sm font-semibold text-red-700 hover:bg-red-100"
            >
              <LogOut size={16} />
              Logout
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
