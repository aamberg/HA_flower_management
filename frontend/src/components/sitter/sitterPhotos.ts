import type { Flower, Language } from "../../api/types";
import type { Translator } from "../../i18n";
import { sanitizeImageDataUrl } from "./sitterEscape";

const BLOB_TO_DATA_TIMEOUT_MS = 10_000;

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    if (typeof FileReader === "undefined") {
      resolve(null);
      return;
    }
    const reader = new FileReader();
    const timer = globalThis.setTimeout(() => {
      try {
        reader.abort();
      } catch {
        // ignore abort error
      }
      resolve(null);
    }, BLOB_TO_DATA_TIMEOUT_MS);

    reader.onload = () => {
      globalThis.clearTimeout(timer);
      const result = typeof reader.result === "string" ? reader.result : null;
      resolve(sanitizeImageDataUrl(result));
    };
    reader.onerror = () => {
      globalThis.clearTimeout(timer);
      resolve(null);
    };
    reader.readAsDataURL(blob);
  });
}

/**
 * Convert a fetched photo URL (data:, blob:, or http(s):) into a validated
 * `data:image/...` URL so it renders reliably inside sandboxed preview and print iframes.
 */
export async function resolvePhotoToDataUrl(url: string): Promise<string | null> {
  if (!url || !url.trim()) return null;
  const direct = sanitizeImageDataUrl(url);
  if (direct) return direct;
  if (typeof fetch !== "function") return null;

  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await blobToDataUrl(blob);
  } catch {
    return null;
  }
}

export interface LoadSitterPhotoDataUrlsOptions {
  flowers: readonly Flower[];
  getPhotoUrl: (photoId: string, size?: "full" | "thumb") => Promise<string>;
  onProgress?: (loaded: number, total: number) => void;
  isCancelled?: () => boolean;
}

/**
 * Fetch the latest thumbnail for each flower with photos and embed as validated `data:` URLs.
 * Failures are silently omitted so cards fall back to the clean sprout placeholder icon.
 */
export async function loadSitterPhotoDataUrls({
  flowers,
  getPhotoUrl,
  onProgress,
  isCancelled,
}: LoadSitterPhotoDataUrlsOptions): Promise<Record<string, string>> {
  const targets: Array<{ flowerId: string; photoId: string }> = [];
  for (const flower of flowers) {
    const latest = flower.photos?.[flower.photos.length - 1];
    if (latest?.id) {
      targets.push({ flowerId: flower.id, photoId: latest.id });
    }
  }

  const total = targets.length;
  onProgress?.(0, total);
  if (total === 0) return {};

  const result: Record<string, string> = {};
  let completed = 0;

  await Promise.all(
    targets.map(async ({ flowerId, photoId }) => {
      try {
        const rawUrl = await getPhotoUrl(photoId, "thumb");
        if (isCancelled?.()) return;
        const dataUrl = await resolvePhotoToDataUrl(rawUrl);
        if (isCancelled?.()) return;
        if (dataUrl) {
          result[flowerId] = dataUrl;
        }
      } catch {
        // gracefully fall back to placeholder SVG
      } finally {
        completed += 1;
        if (!isCancelled?.()) {
          onProgress?.(completed, total);
        }
      }
    }),
  );

  return result;
}

export function getSitterDateLocale(language: Language): string {
  return language === "de" ? "de-DE" : "en-US";
}

export function formatShortPrintDate(date: Date, language: Language): string {
  return new Intl.DateTimeFormat(getSitterDateLocale(language), {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);
}

export function formatMediumPrintDate(date: Date, language: Language): string {
  return new Intl.DateTimeFormat(getSitterDateLocale(language), {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

export function formatSitterTaskLabel(
  t: Translator,
  kind: "water" | "fertilize" | "rotate",
): string {
  switch (kind) {
    case "water":
      return t("sitter.taskWater");
    case "fertilize":
      return t("sitter.taskFertilize");
    case "rotate":
      return t("sitter.taskRotate");
  }
}
