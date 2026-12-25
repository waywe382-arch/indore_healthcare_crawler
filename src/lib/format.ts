export const NOT_AVAILABLE = "Not available";

export function isSafeHttpUrl(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function isEmailAddress(raw: string | null | undefined): raw is string {
  return Boolean(raw && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.trim()));
}

export function cleanText(value: unknown): string | null {
  const str = String(value ?? "").trim();
  if (!str || str === "—") return null;
  return str;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatHost(urlStr: string): string {
  try {
    return new URL(urlStr).hostname.replace(/^www\./, "");
  } catch {
    return urlStr;
  }
}

export function formatDuration(
  startIso: string | null | undefined,
  endIso: string | null | undefined
): string {
  if (!startIso || !endIso) return "—";
  const diffSec = Math.round(
    (new Date(endIso).getTime() - new Date(startIso).getTime()) / 1000
  );
  if (!Number.isFinite(diffSec) || diffSec < 0) return "—";
  if (diffSec < 60) return `${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${mins}m ${secs}s`;
}
