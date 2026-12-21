import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
  XCircle,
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

export default function AdminPayments() {
  const navigate = useNavigate();
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);

  const [filters, setFilters] = useState({
    search: "",
    status: "all",
    payment_method: "all",
    buyer: "",
    farmer: "",
    start_date: "",
    end_date: "",
  });

  const [verifyModal, setVerifyModal] = useState(null);
  const [remarks, setRemarks] = useState("");
  const [verifying, setVerifying] = useState(false);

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
          throw new Error("Unable to verify administrator account.");
        }
        const profile = await profileRes.json();
        if (profile.role !== "admin") {
          navigate("/dashboard");
          return;
        }

        const params = new URLSearchParams();
        if (filters.search.trim()) params.set("search", filters.search.trim());
        if (filters.status !== "all") params.set("status", filters.status);
        if (filters.payment_method !== "all") {
          params.set("payment_method", filters.payment_method);
        }
        if (filters.buyer.trim()) params.set("buyer", filters.buyer.trim());
        if (filters.farmer.trim()) params.set("farmer", filters.farmer.trim());
        if (filters.start_date) params.set("start_date", filters.start_date);
        if (filters.end_date) params.set("end_date", filters.end_date);

        const url = params.toString()
          ? `/api/payments/admin/transactions/?${params.toString()}`
          : "/api/payments/admin/transactions/";

        const res = await apiFetch(url);
        const data = await parseJsonSafe(res);
        if (!res.ok) {
          throw new Error(
            extractErrorMessage(data, "Unable to load admin payment records.")
          );
        }
        setOverview(data);
        setError("");
      } catch (err) {
        setError(err.message || "Failed to load admin payments.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [filters, navigate]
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

  const handleOpenReceipt = async (txId) => {
    setReceiptTx(null);
    setReceiptError("");
    setReceiptLoading(true);
    try {
      const res = await apiFetch(`/api/payments/transactions/${txId}/`);
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          extractErrorMessage(data, "Unable to load transaction receipt.")
        );
      }
      setReceiptTx(data);
    } catch (err) {
      setReceiptError(err.message);
    } finally {
      setReceiptLoading(false);
    }
  };

  const handleConfirmVerify = async (e) => {
    e.preventDefault();
    if (!verifyModal) return;
    setVerifying(true);
    setFeedback(null);
    try {
      const res = await apiFetch(
        `/api/payments/admin/transactions/${verifyModal.tx.id}/verify/`,
        {
          method: "POST",
          body: JSON.stringify({
            action: verifyModal.action,
            remarks: remarks.trim(),
          }),
        }
      );
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          extractErrorMessage(data, "Payment verification update failed.")
        );
      }
      setVerifyModal(null);
      setRemarks("");
      setFeedback({ type: "success", text: data.message });
      await loadData(true);
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setVerifying(false);
    }
  };

  const hasFilters = Boolean(
    filters.search ||
      filters.status !== "all" ||
      filters.payment_method !== "all" ||
      filters.buyer ||
      filters.farmer ||
      filters.start_date ||
      filters.end_date
  );

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f5f2e8] text-[#315d3d]">
        <Loader2 className="h-9 w-9 animate-spin" />
        <p className="font-semibold">Loading Admin Payment Management...</p>
      </div>
    );
  }

  const summary = overview?.summary;
  const transactions = overview?.transactions || [];
  const awaitingLots = overview?.awaiting_buyer_lots || [];

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role="admin" />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <Link
            to="/admin-dashboard"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#315d3d] hover:underline"
          >
            <ArrowLeft size={17} /> Back to Admin Panel
          </Link>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadData(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#203d2e] px-4 py-2 text-xs font-bold text-white hover:bg-[#315d3d] disabled:opacity-60"
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Refreshing..." : "Refresh Transactions"}
          </button>
        </div>

        <div className="mb-8 rounded-3xl bg-[#203d2e] p-6 text-white shadow-sm sm:p-7">
          <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#dfbd70]">
            <ShieldCheck size={16} />
            Administrator Payment Verification
          </div>
          <h1 className="text-2xl font-bold sm:text-3xl">
            Payment &amp; Transaction Management
          </h1>
          <p className="mt-1 text-sm text-white/80">
            Audit auction transactions, verify manual/simulated buyer submissions, and monitor completed and pending settlement totals.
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

        {/* Totals Overview */}
        <section className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">Total Completed Amount</span>
              <CheckCircle2 size={19} className="text-[#315d3d]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#315d3d]">
              ₹{Number(summary?.total_completed_amount || 0).toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {summary?.completed_count ?? 0} verified transaction(s)
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">Total Pending Amount</span>
              <Clock size={19} className="text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-800">
              ₹{Number(summary?.total_pending_amount || 0).toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-[11px] text-gray-500">
              Verify: ₹{Number(summary?.total_pending_verification_amount || 0).toLocaleString("en-IN")} • Unpaid Lots: ₹
              {Number(summary?.total_awaiting_buyer_amount || 0).toLocaleString("en-IN")}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">Pending Verifications</span>
              <CreditCard size={19} className="text-[#a47b32]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[#203d2e]">
              {summary?.pending_verification_count ?? 0}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {summary?.awaiting_buyer_count ?? 0} won lot(s) awaiting buyer
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">Total / Rejected Txns</span>
              <XCircle size={19} className="text-red-600" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[#203d2e]">
              {summary?.total_transactions_count ?? 0}
            </p>
            <p className="mt-1 text-xs text-red-700">
              {summary?.rejected_count ?? 0} rejected (₹
              {Number(summary?.total_rejected_amount || 0).toLocaleString("en-IN")})
            </p>
          </div>
        </section>

        {/* Search & Filter Toolbar */}
        <section className="mb-6 rounded-3xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#203d2e]">
              Search &amp; Filter Transactions
            </h2>
            {hasFilters && (
              <button
                type="button"
                onClick={() =>
                  setFilters({
                    search: "",
                    status: "all",
                    payment_method: "all",
                    buyer: "",
                    farmer: "",
                    start_date: "",
                    end_date: "",
                  })
                }
                className="inline-flex items-center gap-1 rounded-xl bg-[#f5f2e8] px-3 py-1 text-xs font-bold text-[#315d3d] hover:bg-[#eae6d8]"
              >
                <RotateCcw size={12} /> Reset Filters
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                type="text"
                value={filters.search}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, search: e.target.value }))
                }
                placeholder="Search TXN ID, lot, buyer, farmer..."
                className="w-full rounded-xl border border-[#d6cfb8] bg-[#faf8f2] py-2 pl-9 pr-3 text-xs outline-none focus:border-[#315d3d] focus:bg-white"
              />
            </div>

            <input
              type="text"
              value={filters.buyer}
              onChange={(e) =>
                setFilters((p) => ({ ...p, buyer: e.target.value }))
              }
              placeholder="Filter by Buyer username..."
              className="rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2 text-xs outline-none focus:border-[#315d3d] focus:bg-white"
            />

            <input
              type="text"
              value={filters.farmer}
              onChange={(e) =>
                setFilters((p) => ({ ...p, farmer: e.target.value }))
              }
              placeholder="Filter by Farmer username..."
              className="rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2 text-xs outline-none focus:border-[#315d3d] focus:bg-white"
            />

            <div className="grid grid-cols-2 gap-2">
              <select
                value={filters.payment_method}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, payment_method: e.target.value }))
                }
                aria-label="Filter by payment method"
                className="rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-2.5 py-2 text-xs outline-none focus:border-[#315d3d]"
              >
                <option value="all">All Methods</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cash">Cash</option>
              </select>

              <select
                value={filters.status}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, status: e.target.value }))
                }
                aria-label="Filter by verification status"
                className="rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-2.5 py-2 text-xs outline-none focus:border-[#315d3d]"
              >
                <option value="all">All Statuses</option>
                <option value="pending_verification">Pending Verification</option>
                <option value="approved">Completed</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-gray-500">
                From Date
              </label>
              <input
                type="date"
                value={filters.start_date}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, start_date: e.target.value }))
                }
                className="w-full rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2 text-xs outline-none focus:border-[#315d3d]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-gray-500">
                To Date
              </label>
              <input
                type="date"
                value={filters.end_date}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, end_date: e.target.value }))
                }
                className="w-full rounded-xl border border-[#d6cfb8] bg-[#faf8f2] px-3 py-2 text-xs outline-none focus:border-[#315d3d]"
              />
            </div>
          </div>
        </section>

        {/* Transactions Table */}
        <section className="mb-8 rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-xl font-bold text-[#203d2e]">
            Payment Transactions ({transactions.length})
          </h2>

          {transactions.length === 0 ? (
            <div className="rounded-2xl bg-[#f5f2e8] p-10 text-center text-sm text-gray-500">
              {hasFilters
                ? "No payment transactions match your filters."
                : "No buyer payment confirmations submitted yet."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#e5dfcf] text-xs uppercase text-gray-500">
                    <th className="py-3 pr-4">Transaction ID / Date</th>
                    <th className="py-3 pr-4">Auction Lot</th>
                    <th className="py-3 pr-4">Buyer → Farmer</th>
                    <th className="py-3 pr-4">Method</th>
                    <th className="py-3 pr-4">Amount</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3 text-right">Verification Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0ebe0]">
                  {transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#faf8f2]">
                      <td className="py-3 pr-4">
                        <p className="font-mono text-xs font-bold text-[#203d2e]">
                          {tx.transaction_id}
                        </p>
                        <p className="text-[11px] text-gray-500">
                          {new Date(tx.created_at).toLocaleString()}
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-bold text-[#203d2e]">
                          {tx.lot_name}
                        </p>
                        <p className="text-xs text-gray-500">
                          {tx.lot_quantity} kg @ ₹{tx.winning_bid}/kg
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        <p className="font-semibold text-[#203d2e]">
                          Buyer: {tx.buyer_username}
                        </p>
                        <p className="text-gray-600">
                          Farmer: {tx.farmer_username}
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <PaymentMethodBadge
                          method={tx.payment_method}
                          label={tx.payment_method_display}
                        />
                        {tx.payer_reference && (
                          <p className="mt-1 max-w-[160px] truncate text-[11px] text-gray-500">
                            {tx.payer_reference}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-bold text-[#315d3d]">
                        ₹{Number(tx.amount).toLocaleString("en-IN")}
                      </td>
                      <td className="py-3 pr-4">
                        <TransactionStatusBadge
                          status={tx.status}
                          label={tx.status_display}
                        />
                        {tx.admin_remarks && (
                          <p className="mt-1 max-w-[170px] truncate text-[11px] text-gray-500">
                            Note: {tx.admin_remarks}
                          </p>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenReceipt(tx.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#315d3d] px-2.5 py-1.5 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                          >
                            <Receipt size={12} /> Receipt
                          </button>

                          {tx.status === "pending_verification" && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setRemarks("");
                                  setVerifyModal({ tx, action: "approve" });
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#315d3d] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#244a30]"
                              >
                                <CheckCircle2 size={12} /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRemarks("");
                                  setVerifyModal({ tx, action: "reject" });
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-700"
                              >
                                <XCircle size={12} /> Reject
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Unsubmitted Sold Lots */}
        {awaitingLots.length > 0 && (
          <section className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-bold text-[#203d2e]">
              Sold Auctions Awaiting Buyer Submission ({awaitingLots.length})
            </h2>
            <div className="grid gap-4 md:grid-cols-2">
              {awaitingLots.map((lot) => (
                <div
                  key={lot.lot_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e5dfcf] bg-[#faf8f2] p-4 text-xs"
                >
                  <div>
                    <p className="text-sm font-bold text-[#203d2e]">
                      {lot.lot_name}
                    </p>
                    <p className="text-gray-600">
                      Winner: <strong>{lot.winner_username}</strong> • Farmer:{" "}
                      <strong>{lot.farmer_username}</strong>
                    </p>
                    <p className="mt-1 font-bold text-[#315d3d]">
                      Payable: ₹{Number(lot.total_payable).toLocaleString("en-IN")} ({lot.quantity} kg × ₹{lot.winning_bid})
                    </p>
                  </div>
                  <LotPaymentStatusBadge
                    status={lot.lot_payment_status}
                    label={lot.lot_payment_status_display}
                  />
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Approve / Reject Verification Modal */}
      {verifyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xl font-bold text-[#203d2e]">
                {verifyModal.action === "approve"
                  ? "Approve Payment Verification"
                  : "Reject Payment Verification"}
              </h3>
              <button
                type="button"
                onClick={() => setVerifyModal(null)}
                className="rounded-xl p-1.5 text-gray-500 hover:bg-[#f5f2e8]"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-sm text-gray-600">
              {verifyModal.action === "approve"
                ? "Confirm verification for "
                : "Reject manual payment confirmation for "}
              <strong className="font-mono text-[#203d2e]">
                {verifyModal.tx.transaction_id}
              </strong>{" "}
              (<strong>₹{Number(verifyModal.tx.amount).toLocaleString("en-IN")}</strong> via{" "}
              {verifyModal.tx.payment_method_display})?
            </p>

            <form onSubmit={handleConfirmVerify} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#203d2e]">
                  Verification Remarks {verifyModal.action === "reject" ? "(recommended)" : "(optional)"}
                </label>
                <textarea
                  rows="3"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder={
                    verifyModal.action === "approve"
                      ? "e.g. Verified manual payment confirmation."
                      : "e.g. Please provide a valid settlement confirmation note."
                  }
                  className="w-full rounded-xl border border-[#d6cfb8] px-3.5 py-2.5 text-sm outline-none focus:border-[#315d3d]"
                />
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => setVerifyModal(null)}
                  className="flex-1 rounded-xl border border-[#e5dfcf] py-2.5 text-sm font-semibold text-[#233d2e] hover:bg-[#f5f2e8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={verifying}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold text-white disabled:opacity-50 ${
                    verifyModal.action === "approve"
                      ? "bg-[#315d3d] hover:bg-[#244a30]"
                      : "bg-red-600 hover:bg-red-700"
                  }`}
                >
                  {verifying
                    ? "Processing..."
                    : verifyModal.action === "approve"
                    ? "Approve & Mark Paid"
                    : "Confirm Reject"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
