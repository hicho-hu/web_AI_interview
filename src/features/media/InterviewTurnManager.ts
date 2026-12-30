export interface BoundaryRequest {
  transcript: string;
  silence_ms: number;
  revision: number;
  supplement_to_turn_id?: string;
  asset_id?: string;
}
export interface BoundaryVerdict {
  revision: number;
  complete: boolean;
  available: boolean;
  wait_ms: number;
  transcript?: string;
}

// Both clients use the same backend verdict and timing policy. An ASR sentence
// ending or a short acoustic pause never submits an interview answer on its own.
export class InterviewTurnManager {
  private revision = 0;
  private text = '';
  private quiet = 0;
  private done = false;
  private final = false;
  private holding = false;
  private waitingForText = false;
  private checked = '';
  private captionQuiet = 0;
  private retryAt = 0;
  private failures = 0;
  private verdict: BoundaryVerdict | null = null;
  private pending: Promise<BoundaryVerdict | null> | null = null;
  private lastState = '';
  constructor(
    private check: (body: BoundaryRequest) => Promise<BoundaryVerdict | null>,
    private onComplete: () => void,
    private onState: (state: 'speaking' | 'thinking' | 'unavailable') => void = () => undefined,
  ) {}
  caption(value: string, final = true) {
    const text = value.trim();
    this.final = final;
    if (text === this.text) {
      this.ready();
      return;
    }
    this.text = text;
    this.captionQuiet = this.quiet;
    this.retryAt = this.failures = 0;
    this.revision++;
    this.pending = null;
    this.waitingForText = false;
    this.checked = '';
    this.verdict = null;
  }
  resume() {
    if (this.done) return;
    this.revision++;
    this.pending = null;
    this.quiet = 0;
    this.verdict = null;
    this.waitingForText = true;
    this.checked = '';
    this.retryAt = this.failures = this.captionQuiet = 0;
    this.holding = false;
    this.final = false;
    this.state('speaking');
  }
  activity() {
    // Invalidate an in-flight verdict on the first voiced frame after a pause.
    if (this.quiet >= 400) this.resume();
    this.quiet = 0;
  }
  get needsTranscript() {
    return !this.holding && (!this.text || this.waitingForText);
  }
  checkpoint() {
    return this.revision;
  }
  invalidateTranscript() {
    if (this.done) return;
    this.revision++;
    this.pending = null;
    this.waitingForText = true;
    this.verdict = null;
    this.checked = '';
  }
  recover(revision: number, value: BoundaryVerdict) {
    if (this.done || this.holding || revision !== this.revision || !value.transcript?.trim()) return false;
    this.waitingForText = false;
    this.caption(value.transcript, true);
    this.prediction(value.transcript, value);
    return true;
  }
  private stable() {
    return this.final || (this.quiet >= 1200 && this.quiet - this.captionQuiet >= 600);
  }
  private state(value: 'speaking' | 'thinking' | 'unavailable') {
    if (this.lastState !== value) {
      this.lastState = value;
      this.onState(value);
    }
  }
  hold() {
    this.holding = true;
    this.revision++;
    this.pending = null;
    this.verdict = null;
    this.state('thinking');
  }
  prediction(text: string, value: BoundaryVerdict) {
    if (this.done || this.holding || this.waitingForText || text.trim() !== this.text) return;
    if (
      value.available === true &&
      value.complete === true &&
      Number.isFinite(value.wait_ms) &&
      value.wait_ms >= 400 &&
      value.wait_ms <= 15000
    ) {
      this.verdict = value;
      this.ready();
    }
  }
  pause(quietMs: number) {
    if (this.done) return;
    this.quiet = quietMs;
    if (quietMs >= 1500) this.state('thinking');
    if (this.ready()) return;
    if (
      quietMs < 400 ||
      !this.text ||
      !this.stable() ||
      this.holding ||
      this.waitingForText ||
      this.pending ||
      (this.checked === this.text && (!this.retryAt || quietMs < this.retryAt)) ||
      this.verdict
    )
      return;
    const revision = this.revision,
      text = this.text;
    this.checked = text;
    const pending = Promise.resolve().then(() =>
      this.check({
        transcript: Array.from(text).slice(-6000).join(""),
        silence_ms: Math.min(180000, Math.round(quietMs)),
        revision,
      }),
    );
    this.pending = pending;
    pending
      .then((value) => {
        if (this.done || revision !== this.revision) return;
        if (!value || value.revision !== revision || value.available !== true) {
          this.retry();
          return;
        }
        this.failures = 0;
        // A negative verdict is provisional. The candidate may have naturally
        // stopped without using an explicit closing phrase; check again after
        // more silence instead of permanently latching the first verdict.
        if (value.complete !== true) {
          this.retryAt = this.quiet + Math.min(10000, Math.max(2500, this.quiet));
          return;
        }
        this.retryAt = 0;
        if (
          value.complete !== true ||
          !Number.isFinite(value.wait_ms) ||
          value.wait_ms < 400 ||
          value.wait_ms > 15000
        )
          return;
        this.verdict = value;
        this.ready();
      })
      .catch(() => {
        if (!this.done && revision === this.revision) this.retry();
      })
      .finally(() => {
        if (this.pending === pending) this.pending = null;
      });
  }
  private retry() {
    this.failures++;
    this.retryAt = this.quiet + Math.min(20000, 1500 * 2 ** Math.min(4, this.failures - 1));
    this.state('unavailable');
  }
  private ready() {
    if (
      this.done ||
      this.holding ||
      !this.stable() ||
      !this.verdict ||
      this.waitingForText ||
      this.quiet < this.verdict.wait_ms
    )
      return false;
    this.done = true;
    this.onComplete();
    return true;
  }
  dispose() {
    this.done = true;
    this.revision++;
    this.pending = null;
    this.verdict = null;
  }
}
