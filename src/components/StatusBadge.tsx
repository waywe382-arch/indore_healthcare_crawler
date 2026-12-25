import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import type { JobStatus } from "../types";

const STATUS_STYLES: Record<
  JobStatus,
  { container: string; Icon: typeof CheckCircle2; spin?: boolean }
> = {
  Queued: {
    container: "border-warning/25 bg-warning-soft text-warning",
    Icon: Clock,
  },
  Running: {
    container: "border-primary/25 bg-primary-soft text-primary",
    Icon: Loader2,
    spin: true,
  },
  Completed: {
    container: "border-success/25 bg-success-soft text-success",
    Icon: CheckCircle2,
  },
  Failed: {
    container: "border-danger/25 bg-danger-soft text-danger",
    Icon: XCircle,
  },
};

export function StatusBadge({ status }: { status: JobStatus }) {
  const { container, Icon, spin } = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold leading-none whitespace-nowrap ${container}`}
    >
      <Icon
        className={`h-3 w-3 shrink-0 ${spin ? "animate-spin" : ""}`}
        aria-hidden="true"
      />
      {status}
    </span>
  );
}
