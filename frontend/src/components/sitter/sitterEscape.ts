/**
 * Pure XSS-safe HTML and SVG string escaping helpers plus image data-URL sanitization.
 */

const HTML_ESCAPE_MAP: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const HTML_ESCAPE_RE = /[&<>"']/g;
const SAFE_DATA_IMAGE_URL_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml)(?:;[a-zA-Z0-9=+-]+)*,/;

/** Escape any text interpolated into HTML/SVG text nodes or double-quoted attributes. */
export function escapeHtml(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(HTML_ESCAPE_RE, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

/**
 * Validate that an image source is a safe raster/SVG `data:image/...` URL.
 * Rejects `javascript:`, `http(s):`, `data:text/html`, and malformed strings.
 */
export function sanitizeImageDataUrl(url: string | null | undefined): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed || !SAFE_DATA_IMAGE_URL_RE.test(trimmed)) {
    return null;
  }
  if (/[\r\n"<>]/.test(trimmed)) {
    return null;
  }
  return trimmed;
}
