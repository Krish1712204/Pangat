// Makes a table QR code on OUR server. The link is never sent anywhere:
// the qrcode package only turns text into a grid of dark and light squares.
// Only a relative import, so Node's test runner can load it directly.

import QRCode from "qrcode";

/** Level Q survives about a quarter of the code being scratched or dirty. */
export const QR_LEVEL = "Q" as const;

/** The white border around the code, in squares. 4 is the standard. */
export const QUIET_ZONE = 4;

export type QrShape = {
  /** Width and height in squares, border included. */
  size: number;
  /** One SVG path with every dark square. Draw it black on a white square. */
  path: string;
};

export function makeQr(text: string): QrShape {
  const code = QRCode.create(text, { errorCorrectionLevel: QR_LEVEL });
  const { size, data } = code.modules;
  let path = "";
  for (let y = 0; y < size; y += 1) {
    let x = 0;
    while (x < size) {
      if (!data[y * size + x]) {
        x += 1;
        continue;
      }
      // Join dark squares in a row into one rectangle: smaller SVG.
      let run = 1;
      while (x + run < size && data[y * size + x + run]) run += 1;
      path += `M${x + QUIET_ZONE} ${y + QUIET_ZONE}h${run}v1h-${run}z`;
      x += run;
    }
  }
  return { size: size + QUIET_ZONE * 2, path };
}
