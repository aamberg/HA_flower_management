import { type ChangeEvent, type RefObject, useEffect, useRef, useState } from "react";
import type { Flower } from "../../api/types";

interface UseFlowerHeroMediaParams {
  flower: Flower;
  latestPhotoId: string | null;
  mountedRef: RefObject<boolean>;
  activeFlowerIdRef: RefObject<string>;
  getPhotoUrl: (photoId: string, size?: "full" | "thumb") => Promise<string>;
  onUploadPhoto: (flowerId: string, file: File) => Promise<void>;
}

export function useFlowerHeroMedia({
  flower,
  latestPhotoId,
  mountedRef,
  activeFlowerIdRef,
  getPhotoUrl,
  onUploadPhoto,
}: UseFlowerHeroMediaParams) {
  const heroFileInputRef = useRef<HTMLInputElement | null>(null);
  const requestedHeroThumbIdsRef = useRef<Set<string>>(new Set());
  const [uploadingHero, setUploadingHero] = useState(false);
  const [heroUrl, setHeroUrl] = useState("");
  const [heroLightboxOpen, setHeroLightboxOpen] = useState(false);
  const [heroLightboxId, setHeroLightboxId] = useState<string | null>(null);
  const [heroLightboxUrl, setHeroLightboxUrl] = useState("");
  const [heroThumbUrls, setHeroThumbUrls] = useState<Record<string, string>>({});

  // Reset cached hero lightbox state when switching plants
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally reset hero lightbox state on flower change
  useEffect(() => {
    requestedHeroThumbIdsRef.current.clear();
    setHeroLightboxOpen(false);
    setHeroLightboxId(null);
    setHeroLightboxUrl("");
    setHeroThumbUrls({});
  }, [flower.id]);

  // Load latest photo for Sticky Hero Header
  useEffect(() => {
    let cancelled = false;
    if (!latestPhotoId) {
      setHeroUrl("");
      setHeroLightboxOpen(false);
      return;
    }
    void getPhotoUrl(latestPhotoId, "full")
      .then((url) => {
        if (!cancelled) {
          setHeroUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHeroUrl("");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [latestPhotoId, getPhotoUrl]);

  // Load active full image when hero lightbox is open
  useEffect(() => {
    if (!heroLightboxOpen) return;
    let cancelled = false;
    const targetId = heroLightboxId ?? latestPhotoId;
    if (!targetId) {
      setHeroLightboxUrl("");
      return;
    }
    void getPhotoUrl(targetId, "full")
      .then((url) => {
        if (!cancelled) setHeroLightboxUrl(url);
      })
      .catch(() => {
        if (!cancelled) setHeroLightboxUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [heroLightboxOpen, heroLightboxId, latestPhotoId, getPhotoUrl]);

  // Load lightbox thumbnails once per photo (without heroThumbUrls in deps)
  useEffect(() => {
    if (!heroLightboxOpen) return;
    const targetFlowerId = flower.id;
    for (const photo of flower.photos) {
      if (requestedHeroThumbIdsRef.current.has(photo.id)) continue;
      requestedHeroThumbIdsRef.current.add(photo.id);
      void getPhotoUrl(photo.id, "thumb")
        .then((url) => {
          if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId || !url) return;
          setHeroThumbUrls((prev) =>
            prev[photo.id] === url ? prev : { ...prev, [photo.id]: url },
          );
        })
        .catch(() => {
          if (activeFlowerIdRef.current === targetFlowerId) {
            requestedHeroThumbIdsRef.current.delete(photo.id);
          }
        });
    }
  }, [heroLightboxOpen, flower.id, flower.photos, getPhotoUrl, mountedRef, activeFlowerIdRef]);

  const handleHeroFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingHero(true);
    try {
      await onUploadPhoto(flower.id, file);
    } finally {
      if (mountedRef.current) setUploadingHero(false);
    }
  };

  const handleOpenHeroLightbox = () => {
    if (!latestPhotoId) return;
    setHeroLightboxId(latestPhotoId);
    setHeroLightboxUrl(heroUrl);
    setHeroLightboxOpen(true);
  };

  return {
    heroFileInputRef,
    uploadingHero,
    heroUrl,
    heroLightboxOpen,
    heroLightboxId,
    heroLightboxUrl,
    heroThumbUrls,
    setHeroLightboxOpen,
    setHeroLightboxId,
    handleHeroFileChange,
    handleOpenHeroLightbox,
  };
}
