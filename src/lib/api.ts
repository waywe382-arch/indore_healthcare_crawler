const API_BASE_URL = "https://indore-healthcare-crawler.vercel.app";

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
