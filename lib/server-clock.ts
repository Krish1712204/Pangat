// Waiting times use the SERVER's clock, never the tablet's: a tablet's clock
// can be minutes wrong. Each data load carries the server's time; we keep
// the difference and add it to the tablet's clock.
// No imports, so Node's test runner can load it directly.

/** How far the server's clock is ahead of this device (negative: behind). */
export function clockOffset(serverNow: number, deviceNow: number): number {
  return serverNow - deviceNow;
}

/** The server's time now, from this device's clock and the offset. */
export function serverTime(deviceNow: number, offset: number): number {
  return deviceNow + offset;
}
