// Shared by the browser (before upload) and our server (before saving).
// No imports, so Node's test runner can load it directly.

/** The shrunk photo must be smaller than this, so it fits in one 1 MB request. */
export const MAX_PHOTO_BYTES = 800 * 1024;

export type PhotoType = { ext: "webp" | "jpg"; contentType: "image/webp" | "image/jpeg" };

/** Reads the first bytes of a file to learn what it really is. Trusts no name or label. */
export function sniffPhotoType(bytes: Uint8Array): PhotoType | null {
  // JPEG starts with FF D8 FF.
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", contentType: "image/jpeg" };
  }
  // WebP is "RIFF", 4 bytes of length, then "WEBP".
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") {
    return { ext: "webp", contentType: "image/webp" };
  }
  return null;
}
