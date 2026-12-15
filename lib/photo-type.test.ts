import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { sniffPhotoType } from "./photo-type.ts";

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

describe("sniffPhotoType", () => {
  it("knows WebP by its RIFF....WEBP header", () => {
    assert.deepEqual(sniffPhotoType(bytes("RIFF", [1, 2, 3, 4], "WEBPVP8 ")), { ext: "webp", contentType: "image/webp" });
  });

  it("knows JPEG by FF D8 FF", () => {
    assert.deepEqual(sniffPhotoType(bytes([0xff, 0xd8, 0xff, 0xe0, 0, 0x10])), { ext: "jpg", contentType: "image/jpeg" });
  });

  it("refuses everything else, whatever the file is called", () => {
    assert.equal(sniffPhotoType(bytes([0x89], "PNG", [13, 10, 26, 10])), null); // PNG
    assert.equal(sniffPhotoType(bytes("GIF89a")), null);
    assert.equal(sniffPhotoType(bytes("<svg xmlns=")), null);
    assert.equal(sniffPhotoType(bytes("RIFF", [1, 2, 3, 4], "WAVEfmt ")), null); // a sound file
    assert.equal(sniffPhotoType(bytes("RIFF")), null); // too short
    assert.equal(sniffPhotoType(new Uint8Array()), null);
  });
});
