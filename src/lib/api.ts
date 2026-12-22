// Same-origin by default (Vercel + local dev). The GitHub Pages build sets
// VITE_API_BASE_URL to the Vercel deployment because Pages has no backend.
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
