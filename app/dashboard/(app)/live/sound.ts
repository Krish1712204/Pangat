// The chime for a new order (counter) or a new ticket (kitchen), made in the
// browser: no sound file.
//
// Browsers slow down timers in hidden tabs (Chrome: after 5 minutes hidden,
// repeating timers run at most once a minute). The audio clock is not slowed
// down, so the repeats are booked AHEAD on the audio clock: a beep every
// repeatS seconds for the next 10 minutes. Each data load moves this forward,
// or cancels it when nothing waits.

const AHEAD_S = 10 * 60;

type Ctx = AudioContext;
type Beep = { nodes: OscillatorNode[]; at: number };

export class Chime {
  private ctx: Ctx | null = null;
  private booked: Beep[] = [];

  private readonly repeatS: number;

  /** repeatS: seconds between repeats while something still waits. */
  constructor(repeatS: number) {
    this.repeatS = repeatS;
  }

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
   * Call after every data load. waiting: how many things wait now (orders to
   * check, tickets not started). fresh: one of them is new to this screen.
   */
  update(waiting: number, fresh: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.on) return;
    const now = ctx.currentTime;
    this.booked = this.booked.filter((b) => b.at > now);

    if (waiting === 0) {
      this.cancel();
      return;
    }
    if (fresh) {
      this.cancel();
      this.beepAt(now + 0.05);
      this.bookFrom(now + this.repeatS);
      return;
    }
    const last = this.booked.at(-1)?.at;
    this.bookFrom(last === undefined ? now + this.repeatS : last + this.repeatS);
  }

  private bookFrom(start: number) {
    if (!this.ctx) return;
    const until = this.ctx.currentTime + AHEAD_S;
    for (let at = start; at <= until; at += this.repeatS) this.beepAt(at);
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
