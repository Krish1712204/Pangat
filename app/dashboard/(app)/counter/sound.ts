// The new-order chime, made in the browser: no sound file.
//
// Browsers slow down timers in hidden tabs (Chrome: after 5 minutes hidden,
// repeating timers run at most once a minute). The audio clock is not slowed
// down, so the repeats are booked AHEAD on the audio clock: a beep every 30
// seconds for the next 10 minutes. Each data load moves this forward, or
// cancels it when no order waits.

const REPEAT_S = 30;
const AHEAD_S = 10 * 60;

type Ctx = AudioContext;
type Beep = { nodes: OscillatorNode[]; at: number };

export class Chime {
  private ctx: Ctx | null = null;
  private booked: Beep[] = [];

  get on() {
    return this.ctx !== null && this.ctx.state === "running";
  }

  /** Must be called from a tap: browsers only allow sound after one. */
  async enable(): Promise<boolean> {
    const AudioCtor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return false;
    this.ctx ??= new AudioCtor();
    try {
      await this.ctx.resume();
    } catch {
      return false;
    }
    this.beepAt(this.ctx.currentTime + 0.05); // so staff hear it works
    return this.on;
  }

  disable() {
    this.cancel();
    void this.ctx?.close();
    this.ctx = null;
  }

  /**
   * Call after every data load. newOrder: an order we had not seen.
   * waiting: how many orders wait now.
   */
  update(waiting: number, newOrder: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.on) return;
    const now = ctx.currentTime;
    this.booked = this.booked.filter((b) => b.at > now);

    if (waiting === 0) {
      this.cancel();
      return;
    }
    if (newOrder) {
      this.cancel();
      this.beepAt(now + 0.05);
      this.bookFrom(now + REPEAT_S);
      return;
    }
    const last = this.booked.at(-1)?.at;
    this.bookFrom(last === undefined ? now + REPEAT_S : last + REPEAT_S);
  }

  private bookFrom(start: number) {
    if (!this.ctx) return;
    const until = this.ctx.currentTime + AHEAD_S;
    for (let at = start; at <= until; at += REPEAT_S) this.beepAt(at);
  }

  private cancel() {
    for (const beep of this.booked) {
      for (const node of beep.nodes) {
        try {
          node.stop();
          node.disconnect();
        } catch {
          // Already finished.
        }
      }
    }
    this.booked = [];
  }

  /** Two short tones, high then low. */
  private beepAt(at: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const nodes: OscillatorNode[] = [];
    [
      { freq: 880, start: 0 },
      { freq: 660, start: 0.18 },
    ].forEach(({ freq, start }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = at + start;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
      nodes.push(osc);
    });
    this.booked.push({ nodes, at });
  }
}
