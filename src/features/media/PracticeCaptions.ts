import { LiveTranscription } from './liveTransport';
import { Pcm16Encoder } from './voiceActivity';
import { useSession } from '../../stores/session';

/** Shares the authorized practice ASR socket; never submits an answer. */
export class PracticeCaptions {
  private closed = false;
  private stopping = false;
  private context: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private live: LiveTranscription | null = null;
  private token = useSession.getState().token;
  private setup: Promise<void>;
  constructor(
    media: MediaStream,
    sessionId: string,
    round: number,
    onCaption: (text: string) => void,
    onUnavailable: () => void,
  ) {
    const valid = () => !this.closed && useSession.getState().token === this.token;
    this.setup = (async () => {
      try {
        const context = new AudioContext();
        this.context = context;
        await context.resume();
        if (!valid() || this.stopping) return;
        await context.audioWorklet.addModule('/pcm-capture.js');
        if (!valid() || this.stopping) return;
        this.live = new LiveTranscription(
          sessionId,
          String(round),
          (text) => {
            if (valid()) onCaption(text);
          },
          () => {
            if (valid()) onUnavailable();
          },
          undefined,
          undefined,
          {
            path: `/question-practice/sessions/${encodeURIComponent(sessionId)}/live-transcription`,
            protocol: 1,
          },
        );
        const encoder = new Pcm16Encoder(context.sampleRate);
        const node = new AudioWorkletNode(context, 'interview-pcm-capture');
        this.node = node;
        node.port.onmessage = (event) => {
          if (valid() && !this.stopping) this.live?.push(encoder.push(new Float32Array(event.data)));
        };
        this.source = context.createMediaStreamSource(media);
        const silent = context.createGain();
        silent.gain.value = 0;
        this.source.connect(node);
        node.connect(silent);
        silent.connect(context.destination);
      } catch {
        if (valid()) onUnavailable();
        this.release();
      }
    })();
  }
  async prepare() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      this.setup,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 1500);
      }),
    ]);
    clearTimeout(timer);
    return !this.closed && !!this.node;
  }
  async finish() {
    this.stopping = true;
    // A slow AudioContext initialization must never hold the recording upload.
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      this.setup,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 1000);
      }),
    ]);
    clearTimeout(timer);
    const value = await this.live?.finish();
    const text = !this.closed && useSession.getState().token === this.token ? value?.text || null : null;
    this.dispose();
    return text;
  }
  private release() {
    this.node?.disconnect();
    this.source?.disconnect();
    if (this.node) this.node.port.onmessage = null;
    this.node = null;
    this.source = null;
    const context = this.context;
    this.context = null;
    if (context && context.state !== 'closed') void context.close().catch(() => undefined);
  }
  dispose() {
    this.closed = true;
    this.live?.dispose();
    this.release();
  }
}
