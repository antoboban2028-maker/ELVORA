import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Award,
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Leaf,
  Loader2,
  MapPin,
  Package,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Trophy,
  User,
  X,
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
  resolveMediaUrl,
} from "./api";

const PAYMENT_METHODS = [
  {
    id: "upi",
    title: "UPI",
    subtitle: "Simulated manual UPI payment confirmation",
    Icon: Smartphone,
  },
  {
    id: "bank_transfer",
    title: "Bank Transfer",
    subtitle: "Simulated manual bank transfer confirmation",
    Icon: Building2,
  },
  {
    id: "cash",
    title: "Cash",
    subtitle: "Simulated cash settlement confirmation",
    Icon: Banknote,
  },
];

export default function BuyerPayments() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);

  const [payModalLot, setPayModalLot] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState("upi");
  const [payerReference, setPayerReference] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [submitting, setSubmitting] = useState(false);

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
        if (profile.role !== "buyer") {
          navigate(profile.role === "admin" ? "/admin-dashboard" : "/dashboard");
          return;
        }

        const payRes = await apiFetch("/api/payments/buyer/");
        if (payRes.status === 401) {
          clearAuthTokens();
          navigate("/login");
          return;
        }
        const payData = await parseJsonSafe(payRes);
        if (!payRes.ok) {
          throw new Error(
            extractErrorMessage(payData, "Unable to load buyer payment data.")
          );
        }
        setOverview(payData);
        setError("");
      } catch (err) {
        setError(err.message || "Failed to load buyer payments.");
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

  const openPaymentModal = (lotRow) => {
    setPayModalLot(lotRow);
    setPaymentMethod("upi");
    setPayerReference("");
    setAcknowledged(false);
  };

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

  const handleSubmitPayment = async (e) => {
    e.preventDefault();
    if (!payModalLot) return;
    if (!acknowledged) {
      setFeedback({
        type: "error",
        text: "Please confirm the simulated / manual payment acknowledgment box before submitting.",
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiFetch("/api/payments/submit/", {
        method: "POST",
        body: JSON.stringify({
          lot_id: payModalLot.lot_id,
          payment_method: paymentMethod,
          payer_reference: payerReference.trim(),
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          extractErrorMessage(data, "Payment confirmation submission failed.")
        );
      }
      setPayModalLot(null);
      setFeedback({ type: "success", text: data.message });
      if (data.transaction) {
        setReceiptTx(data.transaction);
      }
      await loadData(true);
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f5f2e8] text-[#315d3d]">
        <Loader2 className="h-9 w-9 animate-spin" />
        <p className="font-semibold">Loading Buyer Payments...</p>
      </div>
    );
  }

  const summary = overview?.summary;
  const wonLots = overview?.won_lots || [];
  const transactions = overview?.transactions || [];

  return (
    <div className="min-h-screen bg-[#f5f2e8] text-[#233d2e]">
      <Navbar role={user?.role || "buyer"} />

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
            {refreshing ? "Refreshing..." : "Refresh Payments"}
          </button>
        </div>

        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#203d2e] sm:text-3xl">
              Buyer Payments &amp; Settlement
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Review your won cardamom auctions, submit safe simulated/manual payment confirmations, and view receipts.
            </p>
          </div>
          <Link
            to="/browse-lots"
            className="rounded-xl bg-[#315d3d] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#244a30]"
          >
            Browse Auctions
          </Link>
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

        {/* Stats Row */}
        <section className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">Won Auctions</span>
              <Trophy size={19} className="text-[#a47b32]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[#203d2e]">
              {summary?.won_lots_count ?? 0}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">Pending Payment Total</span>
              <Clock size={19} className="text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-800">
              ₹{Number(summary?.total_pending_amount || 0).toLocaleString("en-IN")}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">Completed Payments</span>
              <CheckCircle2 size={19} className="text-[#315d3d]" />
            </div>
            <p className="mt-2 text-3xl font-bold text-[#315d3d]">
              {summary?.completed_count ?? 0}
            </p>
          </div>

          <div className="rounded-2xl border border-[#e5dfcf] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-gray-500">
              <span className="text-xs font-medium">Total Paid Amount</span>
              <CreditCard size={19} className="text-[#315d3d]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#203d2e]">
              ₹{Number(summary?.total_paid_amount || 0).toLocaleString("en-IN")}
            </p>
          </div>
        </section>

        {/* Won Cardamom Lots Section */}
        <section className="mb-10">
          <h2 className="mb-4 text-xl font-bold text-[#203d2e]">
            Won Cardamom Lots ({wonLots.length})
          </h2>

          {wonLots.length === 0 ? (
            <div className="rounded-3xl border border-[#e5dfcf] bg-white p-12 text-center shadow-sm">
              <Trophy size={40} className="mx-auto mb-3 text-[#a47b32]/60" />
              <p className="font-semibold text-[#203d2e]">
                You have not won any completed auctions yet.
              </p>
              <p className="mt-1 text-sm text-gray-500">
                When you win an auction lot, it will appear here for safe payment confirmation.
              </p>
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2">
              {wonLots.map((lot) => {
                const imgSrc = resolveMediaUrl(lot.lot_image);
                const latestTx = lot.latest_transaction;
                return (
                  <div
                    key={lot.lot_id}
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
                        <div className="flex h-36 items-center justify-center bg-[#eae6d8] text-[#315d3d]/50">
                          <Leaf size={36} />
                        </div>
                      )}

                      <div className="p-6">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-xl font-bold text-[#203d2e]">
                              {lot.lot_name}
                            </h3>
                            <p className="text-xs text-gray-500">
                              Harvest: {lot.harvest_date}
                            </p>
                          </div>
                          <LotPaymentStatusBadge
                            status={lot.lot_payment_status}
                            label={lot.lot_payment_status_display}
                          />
                        </div>

                        <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-[#faf8f2] p-3.5 text-xs text-gray-700">
                          <p className="flex items-center gap-1">
                            <Package size={13} className="text-[#315d3d]" />
                            Quantity: <strong>{lot.quantity} kg</strong>
                          </p>
                          <p>
                            Winning Bid: <strong>₹{lot.winning_bid}/kg</strong>
                          </p>
                          <p className="flex items-center gap-1">
                            <Award size={13} className="text-[#a47b32]" />
                            Grade: <strong>{lot.grade || "Ungraded"}</strong>
                          </p>
                          <p className="flex items-center gap-1">
                            <MapPin size={13} className="text-[#315d3d]" />
                            {lot.location || "Unspecified"}
                          </p>
                        </div>

                        <div className="mt-3 rounded-2xl bg-[#e9f0e7] p-3.5 text-xs">
                          <div className="flex items-center justify-between font-bold text-[#203d2e]">
                            <span>Total Payable Amount</span>
                            <span className="text-base text-[#315d3d]">
                              ₹{Number(lot.total_payable).toLocaleString("en-IN")}
                            </span>
                          </div>
                          <p className="mt-1.5 flex items-center gap-1 text-gray-700">
                            <User size={12} className="text-[#315d3d]" />
                            Farmer: <strong>{lot.farmer_username}</strong>
                            {lot.farmer_phone ? ` • ${lot.farmer_phone}` : ""}
                            {!lot.farmer_phone && lot.farmer_email
                              ? ` • ${lot.farmer_email}`
                              : ""}
                          </p>
                        </div>

                        {latestTx?.status === "rejected" && latestTx.admin_remarks && (
                          <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                            <strong>Previous submission rejected: </strong>
                            {latestTx.admin_remarks}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2.5 border-t border-[#e5dfcf] bg-[#faf8f2] p-4">
                      {lot.can_submit_payment ? (
                        <button
                          type="button"
                          onClick={() => openPaymentModal(lot)}
                          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-2.5 text-xs font-bold text-white hover:bg-[#244a30]"
                        >
                          <CreditCard size={15} />
                          {lot.lot_payment_status === "payment_rejected"
                            ? "Resubmit Payment Confirmation"
                            : "Confirm Payment"}
                        </button>
                      ) : (
                        <span className="flex flex-1 items-center justify-center rounded-xl border border-[#e5dfcf] bg-white px-3 py-2 text-xs font-bold text-gray-600">
                          {lot.lot_payment_status === "paid"
                            ? "Payment Verified & Completed"
                            : "Submitted — Awaiting Admin Verification"}
                        </span>
                      )}

                      {latestTx && (
                        <button
                          type="button"
                          onClick={() => handleOpenReceipt(latestTx.id)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#315d3d] bg-white px-4 py-2 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                        >
                          <Receipt size={14} /> Receipt
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Submitted Transactions List */}
        <section className="rounded-3xl border border-[#e5dfcf] bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-xl font-bold text-[#203d2e]">
            My Payment Transactions ({transactions.length})
          </h2>

          {transactions.length === 0 ? (
            <p className="rounded-2xl bg-[#f5f2e8] p-6 text-center text-sm text-gray-500">
              No payment confirmations submitted yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#e5dfcf] text-xs uppercase text-gray-500">
                    <th className="py-3 pr-4">Transaction ID</th>
                    <th className="py-3 pr-4">Lot</th>
                    <th className="py-3 pr-4">Farmer</th>
                    <th className="py-3 pr-4">Method</th>
                    <th className="py-3 pr-4">Amount</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0ebe0]">
                  {transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#faf8f2]">
                      <td className="py-3 pr-4 font-mono text-xs font-bold text-[#203d2e]">
                        {tx.transaction_id}
                      </td>
                      <td className="py-3 pr-4 font-semibold text-[#203d2e]">
                        {tx.lot_name}
                      </td>
                      <td className="py-3 pr-4 text-gray-600">
                        {tx.farmer_username}
                      </td>
                      <td className="py-3 pr-4">
                        <PaymentMethodBadge
                          method={tx.payment_method}
                          label={tx.payment_method_display}
                        />
                      </td>
                      <td className="py-3 pr-4 font-bold text-[#315d3d]">
                        ₹{Number(tx.amount).toLocaleString("en-IN")}
                      </td>
                      <td className="py-3 pr-4">
                        <TransactionStatusBadge
                          status={tx.status}
                          label={tx.status_display}
                        />
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenReceipt(tx.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#315d3d] px-3 py-1 text-xs font-bold text-[#315d3d] hover:bg-[#e9f0e7]"
                        >
                          <Receipt size={12} /> View Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {/* Safe Simulated / Manual Payment Confirmation Modal */}
      {payModalLot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-2 border-b border-[#e5dfcf] pb-3">
              <div>
                <h2 className="text-xl font-bold text-[#203d2e]">
                  Confirm Auction Payment
                </h2>
                <p className="text-xs text-gray-500">
                  {payModalLot.lot_name} • {payModalLot.quantity} kg @ ₹
                  {payModalLot.winning_bid}/kg
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayModalLot(null)}
                className="rounded-xl p-1.5 text-gray-500 hover:bg-[#f5f2e8]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mb-4 rounded-2xl bg-[#203d2e] p-4 text-white">
              <p className="text-xs uppercase tracking-wider text-[#dfbd70]">
                Total Payable
              </p>
              <p className="mt-1 text-2xl font-bold">
                ₹{Number(payModalLot.total_payable).toLocaleString("en-IN")}
              </p>
              <p className="mt-1 text-xs text-white/80">
                Seller: {payModalLot.farmer_username}
              </p>
            </div>

            <div className="mb-4 rounded-xl border border-[#dfbd70] bg-[#fff9eb] p-3 text-xs text-[#6b4f18]">
              <ShieldAlert size={14} className="mr-1.5 inline text-[#a47b32]" />
              <strong>Academic Simulated Workflow:</strong> No real funds are charged or transferred. Never enter card numbers, UPI PINs, passwords, or bank account credentials.
            </div>

            <form onSubmit={handleSubmitPayment} className="space-y-4">
              <div>
                <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-[#203d2e]">
                  Select Payment Method
                </label>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {PAYMENT_METHODS.map(({ id, title, subtitle, Icon }) => {
                    const selected = paymentMethod === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setPaymentMethod(id)}
                        className={`rounded-2xl border p-3 text-left transition ${
                          selected
                            ? "border-[#315d3d] bg-[#e9f0e7] ring-2 ring-[#315d3d]/20"
                            : "border-[#e5dfcf] bg-[#faf8f2] hover:border-[#315d3d]/40"
                        }`}
                      >
                        <Icon
                          size={18}
                          className={
                            selected ? "text-[#315d3d]" : "text-gray-500"
                          }
                        />
                        <p className="mt-2 text-sm font-bold text-[#203d2e]">
                          {title}
                        </p>
                        <p className="mt-0.5 text-[10px] leading-tight text-gray-500">
                          {subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#203d2e]">
                  Non-Sensitive Confirmation Note (optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={payerReference}
                  onChange={(e) => setPayerReference(e.target.value)}
                  placeholder="e.g. Simulated UPI confirmation / Cash settled at auction desk"
                  className="w-full rounded-xl border border-[#d6cfb8] px-3.5 py-2.5 text-sm outline-none focus:border-[#315d3d]"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-[#faf8f2] p-3 text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(e) => setAcknowledged(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#315d3d]"
                />
                <span>
                  I confirm this is a simulated / manual payment submission for admin verification and no real money transfer has occurred.
                </span>
              </label>

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setPayModalLot(null)}
                  className="flex-1 rounded-xl border border-[#e5dfcf] py-2.5 text-sm font-semibold text-[#233d2e] hover:bg-[#f5f2e8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-2.5 text-sm font-bold text-white hover:bg-[#244a30] disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      Recording...
                    </>
                  ) : (
                    "Submit Payment Confirmation"
                  )}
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
