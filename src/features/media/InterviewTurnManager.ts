export interface BoundaryRequest {
  transcript: string;
  silence_ms: number;
  revision: number;
  supplement_to_turn_id?: string;
}
export interface BoundaryVerdict {
  revision: number;
  complete: boolean;
  available: boolean;
  wait_ms: number;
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
    this.revision++;
    this.waitingForText = false;
    this.checked = '';
    this.verdict = null;
  }
  resume() {
    if (this.done) return;
    this.revision++;
    this.quiet = 0;
    this.verdict = null;
    this.waitingForText = true;
    this.checked = '';
    this.holding = false;
    this.final = false;
    this.state('speaking');
  }
  activity() {
    this.quiet = 0;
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
      !this.final ||
      this.holding ||
      this.waitingForText ||
      this.pending ||
      this.checked === this.text ||
      this.verdict
    )
      return;
    const revision = this.revision,
      text = this.text;
    this.checked = text;
    const pending = Promise.resolve().then(() =>
      this.check({ transcript: text, silence_ms: Math.min(180000, Math.round(quietMs)), revision }),
    );
    this.pending = pending;
    pending
      .then((value) => {
        if (this.done || revision !== this.revision) return;
        if (!value || value.revision !== revision || value.available !== true) {
          this.state('unavailable');
          return;
        }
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
        if (!this.done && revision === this.revision) this.state('unavailable');
      })
      .finally(() => {
        if (this.pending === pending) this.pending = null;
      });
  }
  private ready() {
    if (
      this.done ||
      this.holding ||
      !this.final ||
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
    this.verdict = null;
  }
}
