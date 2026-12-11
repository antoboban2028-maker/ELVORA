import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";

function formatRemaining(ms) {
  if (ms <= 0) return "Auction Ended";
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m ${seconds}s`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`;
  }
  return `${minutes}m ${seconds}s`;
}

export default function CountdownTimer({ endTime, onExpire, compact = false }) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const expiredNotifiedRef = useRef(false);

  const endMs = endTime ? new Date(endTime).getTime() : null;

  useEffect(() => {
    expiredNotifiedRef.current = false;
    if (!endMs || Number.isNaN(endMs)) return undefined;

    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= endMs && !expiredNotifiedRef.current) {
        expiredNotifiedRef.current = true;
        if (onExpire) onExpire();
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [endMs, onExpire]);

  if (!endMs || Number.isNaN(endMs)) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-gray-500">
        <Clock size={12} /> No end time set
      </span>
    );
  }

  const remaining = endMs - nowMs;
  const isEnded = remaining <= 0;
  const isUrgent = !isEnded && remaining < 3600 * 1000;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-bold ${
        compact ? "px-2.5 py-0.5 text-[11px]" : "px-3 py-1 text-xs"
      } ${
        isEnded
          ? "bg-gray-200 text-gray-700"
          : isUrgent
          ? "bg-red-100 text-red-700"
          : "bg-[#e9f0e7] text-[#315d3d]"
      }`}
    >
      <Clock size={compact ? 11 : 13} />
      {isEnded ? "Auction Ended" : `${formatRemaining(remaining)} left`}
    </span>
  );
}
