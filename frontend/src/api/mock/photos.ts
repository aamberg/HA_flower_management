import type { Flower, PlantPhoto, UpdatePhotoInput } from "../types";
import {
  MAX_MILESTONE_LABEL_LENGTH,
  MAX_MILESTONE_PHOTOS_PER_FLOWER,
  MAX_PHOTOS_PER_FLOWER,
} from "./storage";

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to read photo file"));
    reader.readAsDataURL(file);
  });
}

export function appendPhotoWithEviction(
  flower: Flower,
  photo: PlantPhoto,
  photoDataUrls: Record<string, string>,
): void {
  flower.photos.push(photo);
  const unpinnedIndices: number[] = [];
  for (let i = 0; i < flower.photos.length; i++) {
    if (!flower.photos[i]!.is_milestone) {
      unpinnedIndices.push(i);
    }
  }
  const overflow = unpinnedIndices.length - MAX_PHOTOS_PER_FLOWER;
  if (overflow <= 0) {
    return;
  }
  const evictSet = new Set(unpinnedIndices.slice(0, overflow));
  const kept: PlantPhoto[] = [];
  for (let i = 0; i < flower.photos.length; i++) {
    const candidate = flower.photos[i]!;
    if (evictSet.has(i)) {
      delete photoDataUrls[candidate.id];
    } else {
      kept.push(candidate);
    }
  }
  flower.photos = kept;
}

export function applyPhotoMilestoneUpdate(
  flower: Flower,
  photo: PlantPhoto,
  input: UpdatePhotoInput,
): void {
  const currentlyPinned = Boolean(photo.is_milestone);
  const targetPinned =
    input.is_milestone !== undefined ? Boolean(input.is_milestone) : currentlyPinned;
  if (targetPinned && !currentlyPinned) {
    const milestoneCount = flower.photos.filter((p) => p.is_milestone).length;
    if (milestoneCount >= MAX_MILESTONE_PHOTOS_PER_FLOWER) {
      throw new Error(`Maximum of ${MAX_MILESTONE_PHOTOS_PER_FLOWER} milestone photos reached.`);
    }
  }
  photo.is_milestone = targetPinned;
  if (!targetPinned) {
    delete photo.milestone_label;
    return;
  }
  if (input.milestone_label === undefined) {
    return;
  }
  if (input.milestone_label === null) {
    delete photo.milestone_label;
    return;
  }
  const trimmed = input.milestone_label.trim();
  if (trimmed.length > MAX_MILESTONE_LABEL_LENGTH) {
    throw new Error(`milestone_label must be at most ${MAX_MILESTONE_LABEL_LENGTH} characters.`);
  }
  if (trimmed) {
    photo.milestone_label = trimmed;
  } else {
    delete photo.milestone_label;
  }
}
