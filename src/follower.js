// One direction at a time. Never echo incoming clock.
export class Follower {
  constructor({ start, stop, step, tempo }) {
    Object.assign(this, { start, stop, step, tempo });
    this.position = 0;
    this.history = [];
    this.bpm = 120;
    this.active = false;
  }
  receive([status, lo, hi], now) {
    if (status === 0xf2) {
      this.position = (lo + 128 * hi) * 6;
      return;
    }
    if (status === 0xfc) {
      this.halt();
      return;
    }
    if (status === 0xfa || status === 0xfb) {
      if (status === 0xfa) this.position = 0;
      this.active = true;
      this.history = [];
      this.start();
      return;
    }
    if (status !== 0xf8) return;
    const h = this.history;
    if (h.length && now - h.at(-1) > 500) h.length = 0;
    h.push(now);
    if (h.length > 25) h.shift();
    if (h.length >= 7 && (h.length === 7 || this.position % 6 === 0)) {
      const bpm = (2500 * (h.length - 1)) / (now - h[0]);
      if (bpm >= 20 && bpm <= 400) {
        this.bpm = bpm;
        this.tempo(Math.round(bpm));
      }
    }
    if (!this.active) return;
    if (this.position % 6 === 0) this.step(this.position / 6, this.bpm);
    this.position++;
  }
  halt() {
    this.active = false;
    this.stop();
  }
}
