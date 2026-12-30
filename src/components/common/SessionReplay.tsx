import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Headphones, LoaderCircle, MonitorPlay, RotateCcw, Upload } from 'lucide-react';
import { api } from '../../services/api';
import { useSession } from '../../stores/session';
import { userStorageKey } from '../../utils/userStorageKey';
import { recordingStore, type SessionRecording } from '../../features/media/recordingStore';
import { loadCapture, uploadSession } from '../../features/media/sessionUpload';
import { signedUrl } from '../../features/media/upload';
import { ErrorState } from './ui';
import { dateText, formatClock } from '../../utils/interview';
import { replayGroups } from '../../features/media/replayGroups';
import type { CaptureResult } from '../../features/media/ConversationCapture';
import { captionsVtt, parseCaptionsVtt, type CaptionCue } from '../../features/media/captions';

export default function SessionReplay({
  interviewId,
  capture,
}: {
  interviewId: string;
  capture?: CaptureResult | null;
}) {
  const userId = useSession((s) => userStorageKey(s.user));
  const [local, setLocal] = useState<SessionRecording[]>([]);
  const [selectedRecording, setSelectedRecording] = useState('');
  const audioPlayer = useRef<HTMLAudioElement>(null);
  const videoPlayer = useRef<HTMLVideoElement>(null);
  const [audio, setAudio] = useState('');
  const [video, setVideo] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [captionUrl, setCaptionUrl] = useState('');
  const [cues, setCues] = useState<CaptionCue[]>([]);
  const [playhead, setPlayhead] = useState(0);
  const [playbackRevision, setPlaybackRevision] = useState(0);
  const remote = useQuery({
    queryKey: ['session-media', interviewId],
    queryFn: () => api.sessionMedia(interviewId),
    retry: false,
  });
  useEffect(() => {
    let active = true;
    void recordingStore
      .list(userId, interviewId)
      .then((value) => {
        if (active) setLocal(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [userId, interviewId]);
  const groups = replayGroups(
    capture ? [...local.filter((entry) => entry.id !== capture.session.id), capture.session] : local,
    remote.data || [],
  );
  const group = groups.find((entry) => entry.id === selectedRecording) || groups.at(-1);
  const session = group?.session;
  const selectedCapture = session?.id === capture?.session.id ? capture : undefined;
  const cloudAudio = group?.audio;
  const cloudVideo = group?.video;
  const cloudCaptions = group?.captions;
  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    setAudio('');
    setVideo('');
    setPlayhead(0);
    setError(null);
    if (session)
      void (selectedCapture ? Promise.resolve(selectedCapture) : loadCapture(session))
        .then((result) => {
          if (!active) return;
          if (result.audio.size) {
            const url = URL.createObjectURL(result.audio);
            urls.push(url);
            setAudio(url);
          }
          if (result.video?.size) {
            const url = URL.createObjectURL(result.video);
            urls.push(url);
            setVideo(url);
          }
        })
        .catch((failure) => { if (active) setError(failure); });
    return () => {
      active = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [group?.id, session?.id, selectedCapture]);
  const audioSource = audio || (cloudAudio?.download_url ? signedUrl(cloudAudio.download_url) : '');
  const videoSource = video || (cloudVideo?.download_url ? signedUrl(cloudVideo.download_url) : '');
  const audioType = (session?.audioType || cloudAudio?.content_type || '').split(';')[0];
  const audioExtension =
    (
      {
        'audio/mp4': 'm4a',
        'audio/mpeg': 'mp3',
        'audio/aac': 'aac',
        'audio/wav': 'wav',
        'audio/x-wav': 'wav',
      } as Record<string, string>
    )[audioType] || 'webm';
  const videoExtension = (session?.videoType || cloudVideo?.content_type || '').includes('mp4')
    ? 'mp4'
    : 'webm';
  const savedRemotely = session
    ? !!session.uploadedAudioId &&
      (!session.videoType || !!session.uploadedVideoId) &&
      (!session.captions?.length || !!session.uploadedCaptionsId)
    : !!cloudAudio && (!cloudVideo || !!cloudVideo.download_url);
  useEffect(() => {
    let active = true,
      url = '';
    const abort = new AbortController();
    setCaptionUrl('');
    setCues([]);
    async function prepareCaptions() {
      let current = session?.captions || [];
      if (!current.length && cloudCaptions?.download_url) {
        const response = await fetch(signedUrl(cloudCaptions.download_url), {
          signal: abort.signal,
          credentials: 'omit',
        });
        if (!response.ok) throw new Error('字幕加载失败，可刷新后重试');
        current = parseCaptionsVtt(await response.text());
      }
      if (!active || !current.length) return;
      url = URL.createObjectURL(captionsVtt(current));
      setCaptionUrl(url);
      setCues(current);
    }
    void prepareCaptions().catch((e) => {
      if (active)
        setError(e instanceof TypeError ? new Error('回放字幕读取失败，请刷新回放链接后重试。') : e);
    });
    return () => {
      active = false;
      abort.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [group?.id, session?.id, cloudCaptions?.download_url]);
  const currentCues = cues.filter((cue) => cue.startMs <= playhead && cue.endMs >= playhead);
  if (!session && !cloudAudio && !cloudVideo && !cloudCaptions)
    return remote.isError ? <ErrorState error={remote.error} retry={() => void remote.refetch()} /> : null;
  async function refreshPlayback() {
    setError(null);
    try {
      await remote.refetch({ throwOnError: true });
      setPlaybackRevision((value) => value + 1);
    } catch (failure) {
      setError(failure);
    }
  }
  function playbackFailed() {
    setError(new Error('回放文件读取失败或链接已过期，请刷新回放链接后重试。'));
  }
  async function retryUpload() {
    if (!session) return;
    setUploading(true);
    setError(null);
    try {
      const updated = await uploadSession(selectedCapture || (await loadCapture(session)), setProgress);
      setLocal((value) => value.map((s) => (s.id === updated.id ? { ...updated } : s)));
      await remote.refetch();
    } catch (e) {
      setError(e);
    } finally {
      setUploading(false);
    }
  }
  return (
    <section className="panel session-replay no-print">
      <div className="panel-heading">
        <div>
          <h2>
            <MonitorPlay size={19} />
            整场面试回放
          </h2>
          <p>包含面试官提问与你的回答。中断后继续录制的内容按片段保存。</p>
        </div>
        <span className="tag">
          {savedRemotely
            ? '已保存到后端'
            : selectedCapture && !selectedCapture.persisted
              ? '待保存 · 请先下载'
              : session ? '当前浏览器备份' : '部分媒体已保存'}
        </span>
      </div>
      {groups.length > 1 && (
        <label className="field recording-select">
          <span>选择录制片段</span>
          <select
            value={group?.id || ''}
            disabled={uploading}
            onChange={(event) => setSelectedRecording(event.target.value)}
          >
            {groups.map((entry, index) => {
              const duration = entry.session?.durationMs || entry.audio?.duration_ms || entry.video?.duration_ms;
              return (
                <option key={entry.id} value={entry.id}>
                  第 {index + 1} 段{entry.startedAt ? ` · ${dateText(entry.startedAt)}` : ''}
                  {duration ? ` · ${formatClock(Math.round(duration / 1000))}` : ''}
                  {entry.audio || entry.session?.audioType ? '' : entry.video ? ' · 录像' : ' · 字幕'}
                </option>
              );
            })}
          </select>
        </label>
      )}
      {session?.status === 'recording' && (
        <div className="info-banner">上次页面意外关闭，以下为已备份的录制；最后未写入的部分可能缺失。</div>
      )}
      {session?.status === 'interrupted' && (
        <div className="info-banner">录制曾中断，此回放保留了中断前的完整片段。续录会作为独立记录保存。</div>
      )}
      {videoSource && (
        <video
          key={`video:${videoSource}:${playbackRevision}`}
          ref={videoPlayer}
          onPlay={() => audioPlayer.current?.pause()}
          controls
          preload="metadata"
          playsInline
          src={videoSource}
          aria-label="整场面试视频回放"
          onError={playbackFailed}
          onTimeUpdate={(event) => setPlayhead(event.currentTarget.currentTime * 1000)}
        >
          {captionUrl && <track kind="subtitles" src={captionUrl} srcLang="zh" label="双方字幕" />}
        </video>
      )}
      {audioSource && (
        <div className="full-audio-player">
          <Headphones size={20} />
          <span>整场面试录音</span>
          <audio
            key={`audio:${audioSource}:${playbackRevision}`}
            ref={audioPlayer}
            onPlay={() => videoPlayer.current?.pause()}
            controls
            preload="metadata"
            src={audioSource}
            aria-label="整场面试语音回放"
            onError={playbackFailed}
            onTimeUpdate={(event) => setPlayhead(event.currentTarget.currentTime * 1000)}
          />
        </div>
      )}
      {!!currentCues.length && (
        <div className="live-captions" aria-label="回放字幕">
          {currentCues.map((cue) => (
            <p key={cue.id}>
              {cue.speaker === 'interviewer' ? '面试官' : '我'}：{cue.text}
            </p>
          ))}
        </div>
      )}
      <div className="session-replay-actions">
        <span>
          {session
            ? formatClock(Math.round(session.durationMs / 1000))
            : cloudAudio?.duration_ms
              ? formatClock(Math.round(cloudAudio.duration_ms / 1000))
              : ''}
          {groups.length > 1 ? ` · 共 ${groups.length} 段录制` : ''}
        </span>
        {audioSource && (
          <a
            className="btn secondary small"
            download={`interview-${interviewId}-audio.${audioExtension}`}
            href={audio || audioSource}
          >
            <Download size={14} />
            下载录音
          </a>
        )}
        {videoSource && (
          <a
            className="btn secondary small"
            download={`interview-${interviewId}-video.${videoExtension}`}
            href={video || videoSource}
          >
            <Download size={14} />
            下载录像
          </a>
        )}
        {captionUrl && (
          <a
            className="btn secondary small"
            download={`interview-${interviewId}-captions.vtt`}
            href={captionUrl}
          >
            <Download size={14} />
            下载字幕
          </a>
        )}
        {(cloudAudio || cloudVideo || cloudCaptions) && (
          <button
            className="btn secondary small"
            disabled={remote.isFetching}
            onClick={() => void refreshPlayback()}
          >
            <RotateCcw size={14} />
            刷新回放链接
          </button>
        )}
        {session &&
          (!session.uploadedAudioId ||
            (session.videoType && !session.uploadedVideoId) ||
            (session.captions?.length && !session.uploadedCaptionsId)) && (
            <button className="btn primary small" disabled={uploading} onClick={() => void retryUpload()}>
              {uploading ? <LoaderCircle className="spin" size={14} /> : <Upload size={14} />}
              {uploading ? `保存中 ${progress}%` : '保存到后端'}
            </button>
          )}
      </div>
      {(error || remote.error) && <ErrorState error={error || remote.error} />}
    </section>
  );
}
