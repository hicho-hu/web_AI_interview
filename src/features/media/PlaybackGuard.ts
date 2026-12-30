/** Playback owns the floor; background sound cannot cancel an AI question. */
export class PlaybackGuard {
  private playing = false;
  private until = 0;
  constructor(private now: () => number = () => Date.now()) {}
  start() {
    this.playing = true;
    this.until = Infinity;
  }
  finish() {
    this.playing = false;
    this.until = this.now() + 120;
  }
  interrupt() {
    this.playing = false;
    this.until = 0;
  }
  get blocked() {
    return this.playing || this.now() < this.until;
  }
}
