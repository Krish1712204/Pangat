// Runs in the browser: shrinks a dish photo before it is sent to our server.
// At most 800 px on the longest side, WebP if this browser can make it,
// otherwise JPG on a white background. Always under MAX_PHOTO_BYTES.

import { MAX_PHOTO_BYTES } from "@/lib/photo-type";

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];
const ACCEPTED_ENDINGS = /\.(jpe?g|png|webp)$/i;
export const PHOTO_ACCEPT = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";

const MAX_SIDE = 800;
const QUALITIES = [0.85, 0.75, 0.65, 0.55, 0.45, 0.35];

export type ShrunkPhoto = { blob: Blob; ext: "webp" | "jpg"; width: number; height: number };

type Picture = { source: CanvasImageSource; width: number; height: number; done: () => void };

async function open(file: File): Promise<Picture> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, done: () => bitmap.close() };
    } catch {
      // Fall back to an <img> below.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

function draw(picture: Picture, width: number, height: number, whiteBackground: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  if (whiteBackground) {
    // JPG has no see-through parts: fill them with white, not black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
  }
  context.imageSmoothingQuality = "high";
  context.drawImage(picture.source, 0, 0, width, height);
  return canvas;
}

export async function shrinkPhoto(file: File): Promise<{ ok: true; photo: ShrunkPhoto } | { ok: false; error: string }> {
  const typeOk = ACCEPTED.includes(file.type) || (file.type === "" && ACCEPTED_ENDINGS.test(file.name));
  if (!typeOk) return { ok: false, error: "Choose a JPG, PNG or WebP photo." };

  let picture: Picture;
  try {
    picture = await open(file);
  } catch {
    return { ok: false, error: "This photo could not be opened. Try another JPG, PNG or WebP photo." };
  }

  try {
    if (!picture.width || !picture.height) {
      return { ok: false, error: "This photo could not be opened. Try another photo." };
    }
    const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
    let width = Math.max(1, Math.round(picture.width * scale));
    let height = Math.max(1, Math.round(picture.height * scale));

    // Can this browser make WebP? Some quietly give PNG instead.
    let canvas = draw(picture, width, height, false);
    const probe = await toBlob(canvas, "image/webp", QUALITIES[0]);
    const webp = probe?.type === "image/webp";
    if (!webp) canvas = draw(picture, width, height, true);
    const type = webp ? "image/webp" : "image/jpeg";

    // Lower the quality until it is small enough, then the size if needed.
    for (let round = 0; round < 4; round += 1) {
      for (const quality of QUALITIES) {
        const blob = round === 0 && quality === QUALITIES[0] && webp ? probe : await toBlob(canvas, type, quality);
        if (blob && blob.type === type && blob.size <= MAX_PHOTO_BYTES) {
          return { ok: true, photo: { blob, ext: webp ? "webp" : "jpg", width, height } };
        }
      }
      width = Math.max(1, Math.round(width * 0.75));
      height = Math.max(1, Math.round(height * 0.75));
      canvas = draw(picture, width, height, !webp);
    }
    return { ok: false, error: "This photo is too big even after shrinking. Try another photo." };
  } catch {
    return { ok: false, error: "This photo could not be shrunk on this phone. Try another photo." };
  } finally {
    picture.done();
  }
}
