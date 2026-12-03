import {
  mapBackendDisplayContentV2,
} from "./mapBackendDisplayContentV2";

export const MAX_IMAGE_DRAFT_BYTES = 5 * 1024 * 1024;

export const IMAGE_DRAFT_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
] as const;

export type ImageDraftMimeType =
  typeof IMAGE_DRAFT_MIME_TYPES[number];

export interface ImageDraft {
  name: string;
  mimeType: string;
  size: number;
  dataInB64: string;
}

const BASE64 =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function readHeader(data: string): number[] {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;

  for (const character of data.slice(0, 24)) {
    const value = BASE64.indexOf(character);

    if (value < 0) break;

    buffer = (buffer << 6) | value;
    bits += 6;

    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 255);
    }
  }

  return bytes;
}

export function detectImageDraftMimeType(
  data: string,
): ImageDraftMimeType | null {
  const bytes = readHeader(data);

  const matches = (
    offset: number,
    expected: number[],
  ) => expected.every(
    (value, index) => bytes[offset + index] === value,
  );

  if (matches(0, [
    137, 80, 78, 71, 13, 10, 26, 10,
  ])) {
    return "image/png";
  }

  if (matches(0, [255, 216, 255])) {
    return "image/jpeg";
  }

  if (
    matches(0, [71, 73, 70, 56, 55, 97]) ||
    matches(0, [71, 73, 70, 56, 57, 97])
  ) {
    return "image/gif";
  }

  if (
    matches(0, [82, 73, 70, 70]) &&
    matches(8, [87, 69, 66, 80])
  ) {
    return "image/webp";
  }

  return null;
}

export function buildImageDraftV2(
  draft: ImageDraft,
) {
  if (
    !Number.isSafeInteger(draft.size) ||
    draft.size <= 0 ||
    draft.size > MAX_IMAGE_DRAFT_BYTES ||
    !draft.name.trim()
  ) {
    return null;
  }

  const data = draft.dataInB64;

  if (
    data.length >
      Math.ceil(MAX_IMAGE_DRAFT_BYTES / 3) * 4 ||
    data.length === 0 ||
    data.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(data)
  ) {
    return null;
  }

  const padding = data.endsWith("==")
    ? 2
    : data.endsWith("=")
      ? 1
      : 0;

  const byteCount = data.length / 4 * 3 - padding;

  if (byteCount !== draft.size) {
    return null;
  }

  const detected = detectImageDraftMimeType(data);

  if (
    detected === null ||
    detected !== draft.mimeType
  ) {
    return null;
  }

  // Local preview only.
  const content = {
    abstractSiteContentType: "SiteContentImage",
    mimeType: detected,
    dataInB64: data,
  };

  return mapBackendDisplayContentV2(content).kind
    === "image"
      ? content
      : null;
}