import { createShareCard, ogAlt, ogContentType, ogSize } from "@/lib/og/share-card";

export const alt = ogAlt;
export const size = ogSize;
export const contentType = ogContentType;

export default async function OpengraphImage() {
  return createShareCard();
}
