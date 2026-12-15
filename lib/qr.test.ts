import assert from "node:assert/strict";
import { describe, it } from "node:test";

import QRCode from "qrcode";

import { QR_LEVEL, QUIET_ZONE, makeQr } from "./qr.ts";
import { readSiteUrl, tableLink } from "./site-url.ts";

const link = "https://pangat.example/t/4f0c2a1e-1b2c-4d3e-8f90-123456789abc";

describe("makeQr", () => {
  it("uses error correction level Q", () => {
    assert.equal(QR_LEVEL, "Q");
    assert.equal(QRCode.create(link, { errorCorrectionLevel: QR_LEVEL }).errorCorrectionLevel.bit, 3);
  });

  it("adds a white border of 4 squares on every side", () => {
    const plain = QRCode.create(link, { errorCorrectionLevel: "Q" }).modules.size;
    const qr = makeQr(link);
    assert.equal(QUIET_ZONE, 4);
    assert.equal(qr.size, plain + 8);
    // No dark square starts inside the border.
    for (const [, x, y] of qr.path.matchAll(/M(\d+) (\d+)/g)) {
      assert.ok(Number(x) >= 4 && Number(y) >= 4 && Number(x) < qr.size - 4 && Number(y) < qr.size - 4);
    }
    // No dark run reaches into the right border.
    for (const [, x, run] of qr.path.matchAll(/M(\d+) \d+h(\d+)/g)) {
      assert.ok(Number(x) + Number(run) <= qr.size - 4);
    }
  });

  it("draws the top-left finder square where it belongs", () => {
    const qr = makeQr(link);
    assert.ok(qr.path.startsWith("M4 4h7v1h-7z"), qr.path.slice(0, 40));
  });

  it("gives the same code for the same link, and a different one for another link", () => {
    assert.deepEqual(makeQr(link), makeQr(link));
    assert.notEqual(makeQr(link).path, makeQr(`${link}0`).path);
  });
});

describe("readSiteUrl", () => {
  it("accepts a real https address with no warning, and drops the end slash", () => {
    assert.deepEqual(readSiteUrl("https://pangat.example/"), { ok: true, base: "https://pangat.example", warning: null });
    assert.equal(tableLink("https://pangat.example", "abc"), "https://pangat.example/t/abc");
  });

  it("warns for localhost, home network addresses and http", () => {
    for (const value of [
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      "http://192.168.1.20:3000",
      "http://10.0.0.5",
      "http://172.20.1.1",
      "http://my-laptop.local:3000",
    ]) {
      const result = readSiteUrl(value);
      assert.ok(result.ok && result.warning?.includes("Do not print cards"), value);
    }
    const http = readSiteUrl("http://pangat.example");
    assert.ok(http.ok && http.warning?.includes("not https"));
  });

  it("refuses a missing or broken SITE_URL", () => {
    assert.equal(readSiteUrl(undefined).ok, false);
    assert.equal(readSiteUrl("  ").ok, false);
    assert.equal(readSiteUrl("pangat.example").ok, false);
    assert.equal(readSiteUrl("ftp://pangat.example").ok, false);
    assert.equal(readSiteUrl("https://pangat.example/?x=1").ok, false);
  });
});
