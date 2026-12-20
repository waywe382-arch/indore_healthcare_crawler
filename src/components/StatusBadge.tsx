import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import type { JobStatus } from "../types";

interface StatusBadgeProps {
  status: JobStatus;
}

const STATUS_META: Record<
  JobStatus,
  {
    textClass: string;
    Icon: typeof CheckCircle2;
    spin?: boolean;
  }
> = {
  Completed: {
    textClass: "text-[#15803D]",
    Icon: CheckCircle2,
  },
  Running: {
    textClass: "text-[#1D4ED8]",
    Icon: Loader2,
    spin: true,
  },
  Queued: {
    textClass: "text-[#B45309]",
    Icon: Clock,
  },
  Failed: {
    textClass: "text-[#B91C1C]",
    Icon: XCircle,
  },
};

export function StatusLabel({ status }: StatusBadgeProps) {
  const { textClass, Icon, spin } = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap ${textClass}`}
    >
      <Icon
        className={`h-3.5 w-3.5 shrink-0 ${spin ? "animate-spin" : ""}`}
        aria-hidden="true"
      />
      <span>{status}</span>
    </span>
  );
}
