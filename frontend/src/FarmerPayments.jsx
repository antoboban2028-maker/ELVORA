import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Package,
  Receipt,
  RefreshCw,
  User,
} from "lucide-react";
import Navbar from "./Navbar";
import PaymentReceiptModal, {
  LotPaymentStatusBadge,
  PaymentMethodBadge,
  TransactionStatusBadge,
} from "./PaymentReceiptModal";
import {
  apiFetch,
  clearAuthTokens,
  extractErrorMessage,
  parseJsonSafe,
} from "./api";

export default function FarmerPayments() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");

  const [receiptTx, setReceiptTx] = useState(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState("");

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
          throw new Error("Unable to load user profile.");
        }
        const profile = await profileRes.json();
        setUser(profile);
        if (profile.role !== "farmer") {
          navigate(profile.role === "admin" ? "/admin-dashboard" : "/dashboard");
          return;
        }

        const payRes = await apiFetch("/api/payments/farmer/");
        if (payRes.status === 401) {
          clearAuthTokens();
          navigate("/login");
          return;
        }
        const data = await parseJsonSafe(payRes);
        if (!payRes.ok) {
          throw new Error(
            extractErrorMessage(data, "Unable to load farmer payment history.")
          );
        }
        setOverview(data);
        setError("");
      } catch (err) {
        setError(err.message || "Failed to load payment history.");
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
      await loadData(false);
    })();
  }, [loadData, navigate]);

  const handleViewTransaction = async (txId) => {
    setReceiptTx(null);
    setReceiptError("");
    setReceiptLoading(true);
    try {
      const res = await apiFetch(`/api/payments/transactions/${txId}/`);
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          extractErrorMessage(data, "Unable to load transaction details.")
        );
      }
      setReceiptTx(data);
    } catch (err) {
      setReceiptError(err.message);
    } finally {
      setReceiptLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f5f2e8] text-[#315d3d]">
        <Loader2 className="h-9 w-9 animate-spin" />
        <p className="font-semibold">Loading Farmer Payment History...</p>
      </div>
    );
  }

  const summary = overview?.summary;
  const soldLots = overview?.sold_lots || [];
  const filteredLots = soldLots.filter((lot) => {
    if (filter === "completed") return lot.lot_payment_status === "paid";
    if (filter === "pending") return lot.lot_payment_status !== "paid";
    return true;
  });

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role={user?.role || "farmer"} />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#315d3d] hover:underline"
          >
            <ArrowLeft size={17} /> Back to Dashboard
          </Link>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadData(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#e5dfcf] bg-white px-4 py-2 text-xs font-bold text-[#203d2e] hover:bg-[#faf8f2] disabled:opacity-60"
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Refreshing..." : "Refresh History"}
          </button>
        </div>

        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#203d2e] sm:text-3xl">
              Farmer Payment History
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Track sold auction lots, winning buyer settlements, pending verifications, and completed payouts.
            </p>
          </div>
          <Link
            to="/my-lots"
            className="rounded-xl border border-[#315d3d] bg-white px-4 py-2 text-sm font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
          >
            View My Lots
          </Link>
        </div>

        {error && (
          <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {/* Summary Cards */}
        <section className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">Sold Lots</span>
              <Package size={19} className="text-[#315d3d]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[#203d2e]">
              {summary?.sold_lots_count ?? 0}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">Pending Payments</span>
              <Clock size={19} className="text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-800">
              ₹{Number(summary?.pending_amount || 0).toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {summary?.pending_count ?? 0} lot(s)
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">Completed Payments</span>
              <CheckCircle2 size={19} className="text-[#315d3d]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#315d3d]">
              ₹{Number(summary?.completed_amount || 0).toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {summary?.completed_count ?? 0} lot(s)
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">Submitted Receipts</span>
              <CreditCard size={19} className="text-[#a47b32]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[#203d2e]">
              {overview?.transactions?.length ?? 0}
            </p>
          </div>
        </section>

        {/* Filter Pills */}
        <div className="mb-5 flex flex-wrap gap-2">
          {[
            ["all", `All Sold Lots (${soldLots.length})`],
            ["pending", `Pending (${summary?.pending_count ?? 0})`],
            ["completed", `Completed (${summary?.completed_count ?? 0})`],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                filter === key
                  ? "bg-[#315d3d] text-white"
                  : "border border-[#e5dfcf] bg-white text-[#233d2e] hover:bg-[#eae6d8]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Sold Lots Payment Table */}
        <section className="mb-8 rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-xl font-bold text-[#203d2e]">
            Sold Lots &amp; Settlement Status
          </h2>

          {filteredLots.length === 0 ? (
            <div className="rounded-2xl bg-[#f5f2e8] p-10 text-center text-sm text-gray-500">
              {soldLots.length === 0
                ? "You do not have any sold auction lots yet."
                : "No sold lots match this payment filter."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#e5dfcf] text-xs uppercase text-gray-500">
                    <th className="py-3 pr-4">Cardamom Lot</th>
                    <th className="py-3 pr-4">Winning Buyer</th>
                    <th className="py-3 pr-4">Amount</th>
                    <th className="py-3 pr-4">Payment Status</th>
                    <th className="py-3 pr-4">Transaction / Method</th>
                    <th className="py-3 pr-4">Date</th>
                    <th className="py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0ebe0]">
                  {filteredLots.map((lot) => {
                    const tx = lot.latest_transaction;
                    return (
                      <tr key={lot.lot_id} className="hover:bg-[#faf8f2]">
                        <td className="py-3 pr-4">
                          <p className="font-bold text-[#203d2e]">
                            {lot.lot_name}
                          </p>
                          <p className="text-xs text-gray-500">
                            {lot.quantity} kg @ ₹{lot.winning_bid}/kg •{" "}
                            {lot.grade || "Ungraded"}
                          </p>
                        </td>
                        <td className="py-3 pr-4">
                          <p className="flex items-center gap-1 font-semibold text-[#203d2e]">
                            <User size={13} className="text-[#315d3d]" />
                            {lot.winner_username || "—"}
                          </p>
                          {(lot.winner_phone || lot.winner_email) && (
                            <p className="text-xs text-gray-500">
                              {lot.winner_phone || lot.winner_email}
                            </p>
                          )}
                        </td>
                        <td className="py-3 pr-4 font-bold text-[#315d3d]">
                          ₹{Number(lot.total_payable).toLocaleString("en-IN")}
                        </td>
                        <td className="py-3 pr-4">
                          <LotPaymentStatusBadge
                            status={lot.lot_payment_status}
                            label={lot.lot_payment_status_display}
                          />
                        </td>
                        <td className="py-3 pr-4">
                          {tx ? (
                            <div className="space-y-1">
                              <p className="font-mono text-xs font-bold text-[#203d2e]">
                                {tx.transaction_id}
                              </p>
                              <PaymentMethodBadge
                                method={tx.payment_method}
                                label={tx.payment_method_display}
                              />
                            </div>
                          ) : (
                            <span className="text-xs text-gray-500">
                              Awaiting buyer submission
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-xs text-gray-600">
                          {tx
                            ? new Date(tx.created_at).toLocaleDateString()
                            : lot.closed_at
                            ? new Date(lot.closed_at).toLocaleDateString()
                            : "—"}
                        </td>
                        <td className="py-3 text-right">
                          {tx ? (
                            <button
                              type="button"
                              onClick={() => handleViewTransaction(tx.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#315d3d] px-3 py-1.5 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                            >
                              <Receipt size={13} /> View Details
                            </button>
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Full Transaction Attempt Log (includes any rejected & resubmitted attempts) */}
        {overview?.transactions?.length > 0 && (
          <section className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-bold text-[#203d2e]">
              Transaction Audit Log ({overview.transactions.length})
            </h2>
            <div className="grid gap-3 md:grid-cols-2">
              {overview.transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e5dfcf] bg-[#faf8f2] p-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#203d2e]">
                        {tx.transaction_id}
                      </span>
                      <TransactionStatusBadge
                        status={tx.status}
                        label={tx.status_display}
                      />
                    </div>
                    <p className="mt-1 text-xs text-gray-600">
                      {tx.lot_name} • Buyer: {tx.buyer_username} •{" "}
                      <strong>
                        ₹{Number(tx.amount).toLocaleString("en-IN")}
                      </strong>
                    </p>
                    <p className="mt-0.5 text-[11px] text-gray-500">
                      {new Date(tx.created_at).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleViewTransaction(tx.id)}
                    className="rounded-xl border border-[#315d3d] bg-white px-3 py-1.5 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                  >
                    Receipt
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      <PaymentReceiptModal
        transaction={receiptTx}
        loading={receiptLoading}
        error={receiptError}
        onClose={() => {
          setReceiptTx(null);
          setReceiptError("");
        }}
      />
    </div>
  );
}
