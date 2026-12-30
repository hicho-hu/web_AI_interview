import { fixWebmDuration } from '@fix-webm-duration/fix';
import { useEffect, useRef, useState } from 'react';
import { App } from 'antd';
import { Circle, LoaderCircle, Mic, RotateCcw, ShieldCheck, Square, Upload, Video } from 'lucide-react';
import type { Mode } from '../../types/domain';
import { api } from '../../services/api';
import { uploadFile } from './upload';
import { ErrorState } from '../../components/common/ui';
import { formatClock } from '../../utils/interview';
import { PracticeCaptions } from './PracticeCaptions';

export default function Recorder({
  mode,
  interviewId,
  turnId,
  practiceId,
  disabled,
  onUploaded,
  onDirty,
  autoUpload = false,
  onUploadingChange,
  liveRound,
  onLiveTranscript,
}: {
  mode: Mode;
  interviewId?: string;
  turnId: string;
  practiceId?: string;
  disabled: boolean;
  onUploaded: (assetId: string, duration: number) => Promise<void>;
  onDirty: (dirty: boolean) => void;
  autoUpload?: boolean;
  onUploadingChange?: (busy: boolean) => void;
  liveRound?: number;
  onLiveTranscript?: (text: string) => void;
}) {
  const [state, setState] = useState<'idle' | 'preparing' | 'recording' | 'stopping' | 'ready' | 'uploading'>('idle');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [duration, setDuration] = useState(0);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const [consent, setConsent] = useState(false);
  const [caption, setCaption] = useState('');
  const [captionNotice, setCaptionNotice] = useState('');
  const captionPanel = useRef<HTMLDivElement>(null);
  const startingCapture = useRef(false);
  const uploading = useRef(false);
  const captions = useRef<PracticeCaptions | null>(null);
  const finalCaption = useRef<Promise<string | null> | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const started = useRef(0);
  const mounted = useRef(true);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const uploaded = useRef<string | null>(null);
  const { message } = App.useApp();
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      captions.current?.dispose();
      if (recorder.current?.state === 'recording') recorder.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
      if (timer.current) clearInterval(timer.current);
    };
  }, []);
  useEffect(() => {
    onDirty(state === 'recording' || state === 'stopping' || !!blob);
  }, [state, blob, onDirty]);
  useEffect(() => {
    if (!blob) {
      setUrl('');
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);
  useEffect(() => {
    if (disabled && recorder.current?.state === 'recording') recorder.current.stop();
  }, [disabled]);
  useEffect(() => {
    if (captionPanel.current) captionPanel.current.scrollTop = captionPanel.current.scrollHeight;
  }, [caption]);
  async function start() {
    if (startingCapture.current || recorder.current?.state === 'recording') return;
    setError(null);
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError(new Error('此浏览器无法录制。请使用 HTTPS 或 localhost，并升级浏览器；也可文字作答。'));
      return;
    }
    if (!consent) {
      setError(new Error('请先勾选本次录音录像授权'));
      return;
    }
    startingCapture.current = true;
    setState('preparing');
    try {
      await api.ensureConsents(mode === 'VIDEO' ? ['MICROPHONE', 'CAMERA'] : ['MICROPHONE']);
      if (!mounted.current) return;
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video:
          mode === 'VIDEO'
            ? {
                width: { ideal: 1280, max: 1280 },
                height: { ideal: 720, max: 720 },
                frameRate: { ideal: 24, max: 30 },
              }
            : false,
      });
      if (!mounted.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      const formats =
        mode === 'VIDEO'
          ? ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
          : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
      const mime = formats.find((f) => MediaRecorder.isTypeSupported(f));
      if (!mime) {
        media.getTracks().forEach((t) => t.stop());
        throw new Error('浏览器没有与后端兼容的录制格式，请使用文字作答');
      }
      const rec = new MediaRecorder(media, {
        mimeType: mime,
        ...(mode === 'VIDEO'
          ? { videoBitsPerSecond: 900000, audioBitsPerSecond: 64000 }
          : { audioBitsPerSecond: 96000 }),
      });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = async () => {
        if (mounted.current) setState('stopping');
        finalCaption.current = captions.current?.finish() || null;
        if (timer.current) clearInterval(timer.current);
        media.getTracks().forEach((t) => t.stop());
        if (!mounted.current) return;
        const type = rec.mimeType.split(';')[0];
        let result = new Blob(chunks, { type });
        const recordedDuration = Math.max(1, Date.now() - started.current);
        if (type.includes('webm')) {
          try {
            result = await fixWebmDuration(result, recordedDuration, { logger: false });
          } catch {
            /* Server can measure packets if the browser cannot add metadata. */
          }
        }
        if (!mounted.current) return;
        if (!result.size) {
          setState('idle');
          setError(new Error('未采集到录音，请检查麦克风后重试。'));
          return;
        }
        setDuration(recordedDuration);
        setBlob(result);
        setState('ready');
        if (autoUpload) void upload(result, recordedDuration);
        if (video.current) video.current.srcObject = null;
      };
      rec.onerror = () => {
        setError(new Error('录制中断，请重新录制或使用文字作答'));
        if (rec.state !== 'inactive') rec.stop();
      };
      media.getTracks().forEach((track) => {
        track.onended = () => {
          if (rec.state === 'recording') rec.stop();
        };
      });
      captions.current?.dispose();
      finalCaption.current = null;
      setCaption('');
      setCaptionNotice('');
      if (practiceId && liveRound)
        captions.current = new PracticeCaptions(
          media,
          practiceId,
          liveRound,
          (value) => {
            if (mounted.current) setCaption(value);
          },
          () => {
            if (mounted.current) setCaptionNotice('实时识别暂不可用，录音继续，停止后将自动补全文字。');
          },
        );
      if (captions.current && !(await captions.current.prepare())) {
        captions.current.dispose();
        captions.current = null;
        setCaptionNotice('实时识别暂不可用，录音继续，停止后将自动补全文字。');
      }
      if (!mounted.current) {
        captions.current?.dispose();
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      recorder.current = rec;
      setBlob(null);
      uploaded.current = null;
      setSeconds(0);
      started.current = Date.now();
      rec.start(1000);
      setState('recording');
      requestAnimationFrame(() => {
        if (video.current) {
          video.current.srcObject = media;
          void video.current.play().catch(() => undefined);
        }
      });
      timer.current = setInterval(() => {
        const sec = Math.floor((Date.now() - started.current) / 1000);
        setSeconds(sec);
      }, 250);
    } catch (e) {
      stream.current?.getTracks().forEach((t) => t.stop());
      captions.current?.dispose();
      if (!mounted.current) return;
      setState('idle');
      setError(
        e instanceof DOMException
          ? new Error(
              e.name === 'NotAllowedError'
                ? '未获得设备权限。可在浏览器地址栏授权，或使用文字回答。'
                : '设备不可用，请检查麦克风或摄像头是否被占用。',
            )
          : e,
      );
    } finally {
      startingCapture.current = false;
    }
  }
  async function upload(recordedBlob = blob, recordedDuration = duration) {
    if (!recordedBlob || uploading.current || !mounted.current) return;
    uploading.current = true;
    setState('uploading');
    onUploadingChange?.(true);
    setError(null);
    try {
      const transcript = await finalCaption.current;
      if (!mounted.current) return;
      if (transcript && onLiveTranscript) {
        onLiveTranscript(transcript);
        setBlob(null);
        setState('idle');
        onDirty(false);
        return;
      }
      if (!uploaded.current) {
        const ticket = await uploadFile(
          recordedBlob,
          {
            filename: `answer-${turnId}.${recordedBlob.type.includes('mp4') ? (mode === 'VIDEO' ? 'mp4' : 'm4a') : 'webm'}`,
            content_type: recordedBlob.type,
            size: recordedBlob.size,
            media_type: practiceId ? 'PRACTICE_AUDIO' : mode === 'VIDEO' ? 'VIDEO' : 'AUDIO',
            ...(practiceId
              ? { practice_session_id: practiceId }
              : { interview_id: interviewId, turn_id: turnId }),
            duration_ms: recordedDuration,
          },
          setProgress,
        );
        uploaded.current = ticket.asset_id;
      }
      if (!mounted.current) return;
      await onUploaded(uploaded.current, recordedDuration);
      if (!mounted.current) return;
      setBlob(null);
      setState('idle');
      onDirty(false);
      void message.success(autoUpload ? '录音已转成文字，可继续编辑' : '回答已提交，正在处理');
    } catch (e) {
      if (mounted.current) { setError(e); setState('ready'); }
    } finally {
      uploading.current = false;
      // Parent needs to unlock its editor even if successful append closes the dialog.
      onUploadingChange?.(false);
    }
  }
  return (
    <div className="recorder">
      <div className={`record-preview ${state === 'recording' ? 'recording' : ''}`}>
        {mode === 'VIDEO' && state === 'recording' ? (
          <video ref={video} muted autoPlay playsInline aria-label="摄像头预览" />
        ) : blob && url ? (
          mode === 'VIDEO' ? (
            <video src={url} controls playsInline aria-label="回答录像回放" />
          ) : (
            <div className="audio-playback">
              <Mic size={36} />
              <audio src={url} controls aria-label="回答录音回放" />
              <span>
                {formatClock(Math.round(duration / 1000))} · {Math.round(blob.size / 1024)} KB
              </span>
            </div>
          )
        ) : (
          <div className="record-idle">
            {mode === 'VIDEO' ? <Video size={40} strokeWidth={1.3} /> : <Mic size={40} strokeWidth={1.3} />}
            <strong>{state === 'recording' ? '正在录制' : '点击开始录制'}</strong>
            <p>
              {state === 'recording'
                ? formatClock(seconds)
                : autoUpload
                  ? '支持连续作答，停止后自动转成文字'
                  : '支持连续作答，停止后可回放或重录'}
            </p>
            {state === 'recording' && (
              <div className="record-wave">
                {Array.from({ length: 16 }, (_, i) => (
                  <i key={i} style={{ animationDelay: `${i * 0.07}s` }} />
                ))}
              </div>
            )}
          </div>
        )}
        {state === 'recording' && (
          <span className="recording-badge">
            <i />
            REC {formatClock(seconds)}
          </span>
        )}
      </div>
      {practiceId && liveRound && (
        <div
          ref={captionPanel}
          className="practice-live-caption"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <strong>实时识别</strong>
          <p>
            {caption ||
              (state === 'recording' ? '正在聆听，请开始回答…' : '开始录音后，这里会实时显示你的回答')}
          </p>
          {captionNotice && <small>{captionNotice}</small>}
        </div>
      )}
      <label className="agreement media-agreement">
        <input
          type="checkbox"
          checked={consent}
          disabled={state !== 'idle'}
          onChange={(e) => setConsent(e.target.checked)}
        />
        <span>
          <ShieldCheck size={13} />
          我授权本次{mode === 'VIDEO' ? '摄像头和麦克风' : '麦克风'}采集，仅用于面试训练。
        </span>
      </label>
      {error !== null && <ErrorState error={error} />}
      <div className="record-actions">
        {state === 'recording' ? (
          <button className="btn danger" onClick={() => {
            if (recorder.current?.state === 'recording') { setState('stopping'); recorder.current.stop(); }
          }}>
            <Square size={15} fill="currentColor" />
            停止录制
          </button>
        ) : state === 'preparing' || state === 'stopping' ? (
          <span className="inline muted"><LoaderCircle className="spin" size={17} />{state === 'preparing' ? '正在连接麦克风…' : '正在保存录音…'}</span>
        ) : state === 'ready' ? (
          <>
            <button
              className="btn secondary"
              disabled={disabled}
              onClick={() => {
                setBlob(null);
                uploaded.current = null;
                setState('idle');
              }}
            >
              <RotateCcw size={16} />
              重新录制
            </button>
            <button className="btn primary" disabled={disabled} onClick={() => void upload()}>
              <Upload size={16} />
              {autoUpload ? '重试转成文字' : '上传并提交回答'}
            </button>
          </>
        ) : state === 'uploading' ? (
          <span className="inline muted">
            <LoaderCircle className="spin" size={17} />
            {autoUpload ? '上传并转写中' : '上传并确认中'} {progress}%
          </span>
        ) : (
          <button className="btn primary" disabled={disabled || !consent} onClick={() => void start()}>
            <Circle size={15} fill="currentColor" />
            开始录制
          </button>
        )}
      </div>
      <p className="record-local-note">
        {autoUpload
          ? '停止录制后自动转写并追加到回答，仍需提交文本才能完成作答。'
          : '未提交的录制仅保存在当前页面，刷新或离开后会丢失。'}
      </p>
    </div>
  );
}
