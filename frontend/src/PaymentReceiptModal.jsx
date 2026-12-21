import {
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Receipt,
  ShieldCheck,
  Smartphone,
  X,
  XCircle,
} from "lucide-react";

const TX_BADGE_MAP = {
  approved: {
    cls: "bg-emerald-100 text-emerald-900",
    label: "Completed",
    Icon: CheckCircle2,
  },
  pending_verification: {
    cls: "bg-amber-100 text-amber-900",
    label: "Pending Verification",
    Icon: Clock,
  },
  rejected: {
    cls: "bg-red-100 text-red-700",
    label: "Rejected",
    Icon: XCircle,
  },
};

const LOT_PAY_BADGE_MAP = {
  paid: "bg-emerald-100 text-emerald-900",
  under_verification: "bg-amber-100 text-amber-900",
  payment_rejected: "bg-red-100 text-red-700",
  pending_payment: "bg-[#dfbd70] text-[#203d2e]",
  not_applicable: "bg-gray-200 text-gray-700",
};

const METHOD_META = {
  upi: { label: "UPI", Icon: Smartphone },
  bank_transfer: { label: "Bank Transfer", Icon: Building2 },
  cash: { label: "Cash", Icon: Banknote },
};

export function TransactionStatusBadge({ status, label }) {
  const cfg = TX_BADGE_MAP[status] || {
    cls: "bg-gray-100 text-gray-700",
    label: label || status,
    Icon: Clock,
  };
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${cfg.cls}`}
    >
      <Icon size={12} />
      {label || cfg.label}
    </span>
  );
}

export function LotPaymentStatusBadge({ status, label }) {
  const cls = LOT_PAY_BADGE_MAP[status] || "bg-gray-100 text-gray-700";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${cls}`}
    >
      <CreditCard size={12} />
      {label || status}
    </span>
  );
}

export function PaymentMethodBadge({ method, label }) {
  const cfg = METHOD_META[method] || {
    label: label || method,
    Icon: CreditCard,
  };
  const Icon = cfg.Icon;
  return (
    <span className="inline-flex items-center gap-1 rounded-lg border border-[#e5dfcf] bg-[#faf8f2] px-2.5 py-1 text-xs font-semibold text-[#203d2e]">
      <Icon size={13} className="text-[#315d3d]" />
      {label || cfg.label}
    </span>
  );
}

export default function PaymentReceiptModal({
  transaction,
  loading = false,
  error = "",
  onClose,
}) {
  if (!transaction && !loading && !error) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl sm:p-7">
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-[#e5dfcf] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-[#e9f0e7] p-2.5 text-[#315d3d]">
              <Receipt size={22} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-[#203d2e]">
                Auction Payment Receipt
              </h2>
              <p className="text-xs text-gray-500">
                ELVORA Transaction Record Details
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt modal"
            className="rounded-xl p-1.5 text-gray-500 hover:bg-[#f5f2e8]"
          >
            <X size={18} />
          </button>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-[#315d3d]">
            <Loader2 className="h-8 w-8 animate-spin" />
            <p className="text-sm font-semibold">Loading transaction receipt...</p>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#203d2e] p-5 text-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-[#dfbd70]">
                    Transaction ID
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold">
                    {transaction.transaction_id}
                  </p>
                </div>
                <TransactionStatusBadge
                  status={transaction.status}
                  label={transaction.status_display}
                />
              </div>

              <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-white/15 pt-4">
                <div>
                  <p className="text-xs text-white/75">Total Auction Amount</p>
                  <p className="text-2xl font-bold text-[#dfbd70]">
                    ₹{Number(transaction.amount).toLocaleString("en-IN")}
                  </p>
                </div>
                <PaymentMethodBadge
                  method={transaction.payment_method}
                  label={transaction.payment_method_display}
                />
              </div>
            </div>

            <div className="rounded-xl border border-[#dfbd70] bg-[#fff9eb] px-3.5 py-2.5 text-xs text-[#6b4f18]">
              <ShieldCheck size={14} className="mr-1.5 inline text-[#a47b32]" />
              Safe Simulated / Manual Payment Confirmation for academic project workflow — no live payment gateway debit or bank credentials stored.
            </div>

            <div className="grid gap-3 rounded-2xl border border-[#e5dfcf] bg-[#faf8f2] p-4 text-xs sm:grid-cols-2">
              <div>
                <p className="text-gray-500">Cardamom Lot</p>
                <p className="font-bold text-[#203d2e]">
                  {transaction.lot_name}
                </p>
                <p className="text-gray-600">
                  {transaction.lot_quantity} kg × ₹{transaction.winning_bid}/kg •{" "}
                  {transaction.lot_grade || "Ungraded"}
                </p>
              </div>
              <div>
                <p className="text-gray-500">Location &amp; Harvest</p>
                <p className="font-semibold text-[#203d2e]">
                  {transaction.lot_location || "Unspecified"}
                </p>
                <p className="text-gray-600">
                  Submitted: {new Date(transaction.created_at).toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-gray-500">Winning Buyer</p>
                <p className="font-bold text-[#203d2e]">
                  {transaction.buyer_username}
                </p>
                {(transaction.buyer_phone || transaction.buyer_email) && (
                  <p className="text-gray-600">
                    {transaction.buyer_phone || transaction.buyer_email}
                  </p>
                )}
              </div>
              <div>
                <p className="text-gray-500">Farmer Seller</p>
                <p className="font-bold text-[#203d2e]">
                  {transaction.farmer_username}
                </p>
                {(transaction.farmer_phone || transaction.farmer_email) && (
                  <p className="text-gray-600">
                    {transaction.farmer_phone || transaction.farmer_email}
                  </p>
                )}
              </div>
            </div>

            {transaction.payer_reference && (
              <div className="rounded-xl bg-[#f5f2e8] px-4 py-3 text-xs text-[#203d2e]">
                <span className="font-bold">Payment Note: </span>
                {transaction.payer_reference}
              </div>
            )}

            {(transaction.verified_by_username || transaction.admin_remarks) && (
              <div className="rounded-xl border border-[#e5dfcf] bg-white px-4 py-3 text-xs text-gray-700">
                {transaction.verified_by_username && (
                  <p className="font-bold text-[#203d2e]">
                    Reviewed by {transaction.verified_by_username} on{" "}
                    {transaction.verified_at
                      ? new Date(transaction.verified_at).toLocaleString()
                      : "—"}
                  </p>
                )}
                {transaction.admin_remarks && (
                  <p className="mt-1">
                    <span className="font-semibold">Admin Remarks: </span>
                    {transaction.admin_remarks}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#315d3d] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#244a30]"
          >
            Close Receipt
          </button>
        </div>
      </div>
    </div>
  );
}
