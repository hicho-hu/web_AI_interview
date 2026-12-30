import { useLeaveConfirmation } from '../features/interviews/useLeaveConfirmation';
import { usePageExitPause } from '../features/interviews/usePageExitPause';
import InterviewLifetime from '../features/interviews/InterviewLifetime';
import ProductLogo from '../components/common/ProductLogo';
import { closingMessage } from '../features/interviews/closing';
import InterviewScene from '../features/media/InterviewScene';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  AudioLines,
  Check,
  Clock3,
  LoaderCircle,
  Mic,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  Volume2,
} from 'lucide-react';
import { api } from '../services/api';
import { completeOperation, operationKey } from '../services/client';
import { queryClient } from '../app/query';
import { useSession } from '../stores/session';
import { userStorageKey } from '../utils/userStorageKey';
import { ConversationCapture, type CaptureResult } from '../features/media/ConversationCapture';
import { joinUtterances, Pcm16Encoder, wavBlob, type Utterance } from '../features/media/voiceActivity';
import {
  LiveTranscription,
  streamAnswer,
  type AnswerEvent,
  type LiveTranscript,
} from '../features/media/liveTransport';
import { captionsVtt, type CaptionCue } from '../features/media/captions';
import { recordingStore, type AnswerDraft } from '../features/media/recordingStore';
import { uploadFile } from '../features/media/upload';
import { uploadSession } from '../features/media/sessionUpload';
import SessionReplay from '../components/common/SessionReplay';
import { ErrorState, Loading, ModeIcon } from '../components/common/ui';
import { formatClock, modeLabels, processingTurn, remainingSeconds } from '../utils/interview';
import type { Interview, Turn } from '../types/domain';
import { randomUUID } from '../utils/uuid';
import { InterviewTurnManager } from '../features/media/InterviewTurnManager';

type Phase =
  | 'idle'
  | 'preparing'
  | 'questioning'
  | 'listening'
  | 'speaking'
  | 'thinking'
  | 'processing'
  | 'paused'
  | 'saving'
  | 'closing'
  | 'stopped';
interface PendingAnswer extends AnswerDraft {
  liveTranscript?: Promise<LiveTranscript | null>;
}
interface LiveAnswer {
  channel?: LiveTranscription;
  encoder: Pcm16Encoder | null;
  cue: CaptionCue;
  turnId: string;
  awaitingNext: boolean;
  supplementTo?: string;
  queuedPcm: Uint8Array[];
  manager?: InterviewTurnManager;
  recovering?: boolean;
  recoveryAt?: number;
}
const labels: Record<Phase, string> = {
  idle: '准备开启连续面试',
  preparing: '正在准备录制设备',
  questioning: '面试官正在提问',
  listening: '面试官正在聆听 · 表达完整后自动接续',
  speaking: '正在聆听你的回答',
  thinking: '我在聆听，你可以继续思考和补充',
  processing: '正在分析回答 · 整场录制持续进行',
  paused: '对话已暂停 · 整场录制持续进行',
  saving: '正在保存整场面试',
  closing: '面试官正在致结束语',
  stopped: '本次录制已结束',
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function ConversationRoom({ initial }: { initial: Interview }) {
  const id = initial.id,
    mode = initial.mode === 'VIDEO' ? 'VIDEO' : 'VOICE';
  const userId = useSession((s) => userStorageKey(s.user));
  const navigate = useNavigate();
  const [phase, setPhase] = useState<Phase>('idle');
  const [active, setActive] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [now, setNow] = useState(Date.now());
  const [recordedFrom, setRecordedFrom] = useState(0);
  const [progress, setProgress] = useState(0);
  const [archive, setArchive] = useState<CaptureResult | null>(null);
  const [revision, setRevision] = useState(0);
  const [pausing, setPausing] = useState(false);
  const [subtitle, setSubtitle] = useState<CaptionCue | null>(null);
  const [captionsVisible, setCaptionsVisible] = useState(true);
  const [captionFallback, setCaptionFallback] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [interactionNotice, setInteractionNotice] = useState('');
  const [idleActions, setIdleActions] = useState(false);
  const processingSince = useRef(0);
  const slowReported = useRef(false);
  const idleSince = useRef(Date.now());
  const lastVoiceAt = useRef(0);
  const switchSample = useRef<{
    turnId: string;
    endedAt: number;
    responseId?: string;
  } | null>(null);
  const turnManager = useRef<InterviewTurnManager | null>(null);
  const streamingRef = useRef(false);
  const streamAbort = useRef<AbortController | null>(null);
  const sendingTurn = useRef('');
  const streamedTurn = useRef('');
  const confirmedTurns = useRef(new Set(initial.current_question ? [initial.current_question.id] : []));
  const suppressedAudio = useRef(new Set<string>());
  const live = useRef<LiveAnswer | null>(null);
  const unheardPreviousTurn = useRef<string | undefined>(undefined);
  const earlySupplement = useRef<{
    value: Utterance;
    transcript?: Promise<LiveTranscript | null>;
    supplementTo: string;
  } | null>(null);
  const skipNext = useRef(false);
  const capture = useRef<ConversationCapture | null>(null);
  const [scene, setScene] = useState<HTMLCanvasElement | null>(null);
  const itemRef = useRef(initial);
  const sending = useRef(false);
  const pending = useRef<PendingAnswer | null>(null);
  const draftWrites = useRef<Promise<void>>(Promise.resolve());
  const submission = useRef<Promise<void>>(Promise.resolve());
  const closing = useRef(false);
  const endingRequested = useRef(false);
  const closingSpeech = useRef('');
  const savedResult = useRef<CaptureResult | null>(null);
  const allowLeave = useRef(false);
  const spoken = useRef('');
  const questionRequest = useRef(0);
  const startTransition = useRef<Promise<unknown> | null>(null);
  const operation = useRef<
    ((value: Utterance, transcript?: Promise<LiveTranscript | null>, supplementTo?: string) => void) | null
  >(null);
  const captureEnded = useRef<() => void>(() => undefined);
  const memoryAtRisk = () => {
    const result = savedResult.current;
    return (
      !!result &&
      !result.persisted &&
      (!result.session.uploadedAudioId ||
        (!!result.video && !result.session.uploadedVideoId) ||
        (!!result.captions && !result.session.uploadedCaptionsId))
    );
  };
  const detail = useQuery({
    queryKey: ['interview', id],
    queryFn: () => api.detail(id),
    initialData: initial,
    refetchInterval: (q) =>
      streamingRef.current ||
      ['COMPLETED', 'CANCELLED', 'FAILED', 'REPORT_FAILED'].includes(q.state.data?.status || '')
        ? false
        : 1500,
  });
  const item = detail.data;
  usePageExitPause(id, item.status === 'IN_PROGRESS');
  itemRef.current = item;
  const turn = item.current_question;
  useEffect(() => {
    processingSince.current = phase === 'processing' ? Date.now() : 0;
    slowReported.current = false;
  }, [phase]);
  useEffect(() => {
    if (
      phase !== 'processing' ||
      !processingSince.current ||
      now - processingSince.current < 8000 ||
      slowReported.current
    )
      return;
    slowReported.current = true;
    setInteractionNotice('服务响应较慢，正在恢复进度。录音会保留，你可以暂停后继续。');
    void api
      .realtimeMetrics(id, [
        {
          sample_id: randomUUID(),
          client: 'WEB',
          event: 'MODEL_WAIT',
          outcome: 'TIMEOUT',
          duration_ms: Math.min(600000, now - processingSince.current),
          turn_id: turn?.id,
        },
      ])
      .catch(() => undefined);
  }, [now, phase, id, turn?.id]);
  useEffect(() => {
    if (!active || !['listening', 'thinking'].includes(phase)) return;
    const quiet = now - idleSince.current;
    if (quiet >= 15000)
      setInteractionNotice(
        quiet >= 30000
          ? '你可以继续思考和补充，不熟悉的话也可以跳过本题。'
          : capture.current?.hasAnswer
            ? '我在聆听，你可以慢慢思考后继续回答。'
            : '可以慢慢思考；如果已经开口，请检查麦克风是否正常收音。',
      );
    setIdleActions(quiet >= 30000);
  }, [now, active, phase]);
  const turns = useQuery({
    queryKey: ['turns', id],
    queryFn: () => api.turns(id),
    refetchInterval: active ? 2000 : false,
  });
  const taskId = turn?.task_id || (item.status === 'PREPARING' ? item.prepare_task_id : null);
  const task = useQuery({
    queryKey: ['task', taskId],
    queryFn: () => api.task(taskId!),
    enabled: !!taskId && (processingTurn(turn?.status) || turn?.status === 'FAILED'),
    refetchInterval: (q) =>
      q.state.data?.status === 'FAILED' || q.state.data?.status === 'SUCCEEDED' ? false : 1500,
  });
  const refresh = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['interview', id] }),
      queryClient.invalidateQueries({ queryKey: ['turns', id] }),
      queryClient.invalidateQueries({ queryKey: ['history-all'] }),
      queryClient.invalidateQueries({ queryKey: ['me'] }),
    ]);
  }, [id]);
  const blocker = useBlocker(
    () =>
      !allowLeave.current &&
      (['IN_PROGRESS', 'PAUSED', 'READY', 'PREPARING', 'DRAFT'].includes(item.status) ||
        capture.current?.active === true ||
        closing.current ||
        memoryAtRisk()),
  );
  useLeaveConfirmation(blocker, async () => {
    if (!(await stopSession(false, true))) throw new Error('录制尚未安全保存，请先处理保存错误');
  });
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (
        ['IN_PROGRESS', 'PAUSED'].includes(itemRef.current.status) ||
        capture.current?.active ||
        closing.current ||
        memoryAtRisk()
      ) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      clearInterval(timer);
      window.removeEventListener('beforeunload', beforeUnload);
      live.current?.channel?.dispose();
      turnManager.current?.dispose();
      streamAbort.current?.abort();
      const current = capture.current;
      if (current?.active) void current.stop(true).catch(() => current.dispose());
      else current?.dispose();
    };
  }, []);
  function persistAnswer(answer: PendingAnswer) {
    if (!userId || userStorageKey(useSession.getState().user) !== userId) return Promise.resolve(false);
    const { liveTranscript: _proof, ...draft } = answer;
    // The immutable WAV is sufficient once the submission body is committed.
    const snapshot = { ...draft, parts: draft.committed ? [] : draft.parts.slice() };
    const writing = draftWrites.current
      .then(() => recordingStore.saveAnswer(userId, id, snapshot))
      .then(() => true, () => {
        setInteractionNotice('当前浏览器无法备份本轮回答，请保持页面打开。');
        return false;
      });
    draftWrites.current = writing.then(() => undefined);
    return writing;
  }
  function acknowledgeAnswer(answer: PendingAnswer) {
    draftWrites.current = draftWrites.current
      .then(() => recordingStore.removeAnswer(userId, id, answer.id))
      .catch(() => undefined);
  }
  async function sendAnswer(answer: PendingAnswer, retry = true) {
    sending.current = true;
    sendingTurn.current = answer.turnId;
    if (!closing.current) setPhase('processing');
    setError(null);
    try {
      await persistAnswer(answer);
      // The microphone remains available while uploading. If the candidate resumes,
      // wait for their next pause and upload the complete answer before committing it.
      while (!answer.committed) {
        await capture.current?.waitForSilence();
        const version = answer.revision;
        if (!answer.assetId) {
          const ticket = await uploadFile(
            answer.blob,
            {
              filename: `speech-${answer.id}.wav`,
              content_type: 'audio/wav',
              media_type: 'AUDIO',
              size: answer.blob.size,
              duration_ms: Math.round(answer.duration),
              interview_id: id,
              turn_id: answer.turnId,
            },
            () => undefined,
          );
          if (version === answer.revision) {
            answer.assetId = ticket.asset_id;
            await persistAnswer(answer);
          }
        }
        await capture.current?.waitForSilence();
        if (version !== answer.revision) continue;
        answer.committed = true;
      }
      // Keep the microphone open while preparing the next question. New speech
      // becomes an explicit supplement to the previous answer, not an answer to an unheard question.
      unheardPreviousTurn.current = answer.turnId;
      switchSample.current = {
        turnId: answer.turnId,
        endedAt: lastVoiceAt.current || Date.now(),
      };
      if (!closing.current) setPhase('processing');
      const transcript = answer.liveTranscript
        ? await Promise.race([answer.liveTranscript, sleep(900).then(() => null)])
        : null;
      answer.endSession ??= endingRequested.current;
      const body = (answer.body ||= {
        ...(answer.endSession ? { end_session: true } : {}),
        ...(answer.supplementTo ? { supplement_to_turn_id: answer.supplementTo } : {}),
        ...(answer.skipQuestion ? { skip_question: true } : {}),
        asset_id: answer.assetId,
        client_duration_ms: Math.round(answer.duration),
        ...(transcript ? { live_transcript_id: transcript.transcriptId } : {}),
      });
      // Freeze and durably store the body and key before the request. A reload
      // after a lost response can reuse exactly the same submission.
      await persistAnswer(answer);
      if (itemRef.current.conversation_features?.streaming_answers) {
        streamingRef.current = true;
        setStreaming(true);
        await queryClient.cancelQueries({ queryKey: ['interview', id] });
        let receivedAudio = false;
        const controller = new AbortController();
        streamAbort.current = controller;
        let responseId: string | undefined;
        await streamAnswer(
          id,
          answer.turnId,
          body,
          answer.requestKey,
          (event: AnswerEvent) => {
            if (controller.signal.aborted || streamAbort.current !== controller) return;
            if (event.response_id) {
              if (responseId && responseId !== event.response_id) return;
              responseId = event.response_id;
            }
            const current = capture.current;
            if (!current) return;
            if (event.type === 'transcript' && event.text)
              current.finalizeCandidate(answer.turnId, event.text);
            if (event.type === 'notice' && event.text) setInteractionNotice(event.text);
            if (event.type === 'closing') {
              current.listening = false;
              setPhase('closing');
            }
            if (!current.active || closing.current) return;
            if (switchSample.current && event.response_id)
              switchSample.current.responseId = event.response_id;
            if (event.type === 'question' && event.turn_id && event.text) {
              const next: Turn = {
                id: event.turn_id,
                question: event.text,
                turn_no: event.turn_no!,
                main_index: event.main_index!,
                turn_type: event.turn_type!,
                competency: event.competency!,
                status: 'WAITING_ANSWER',
                transcript: null,
                task_id: null,
                question_audio: null,
                answer_media: null,
                parent_turn_id: answer.turnId,
              };
              streamedTurn.current = next.id;
              spoken.current = next.id;
              receivedAudio = false;
              if (pending.current === answer) pending.current = null;
              const updated = {
                ...itemRef.current,
                current_question: next,
                current_turn_no: next.turn_no,
              };
              itemRef.current = updated;
              queryClient.setQueryData(['interview', id], updated);
              current.listening = true;
              idleSince.current = Date.now();
              const supplement = live.current;
              if (supplement?.awaitingNext) {
                supplement.awaitingNext = false;
                supplement.turnId = next.id;
                supplement.cue.id = `candidate:${next.id}:${randomUUID()}`;
                suppressedAudio.current.add(next.id);
                activateLiveTranscription(supplement);
                setPhase('speaking');
              }
              const savedSupplement = earlySupplement.current;
              if (savedSupplement) {
                earlySupplement.current = null;
                suppressedAudio.current.add(next.id);
                operation.current?.(
                  savedSupplement.value,
                  savedSupplement.transcript,
                  savedSupplement.supplementTo,
                );
              }
              if (!suppressedAudio.current.has(next.id)) {
                current.protectQuestion();
                setPhase('questioning');
              }
            } else if (
              event.type === 'audio_reset' &&
              event.turn_id &&
              !suppressedAudio.current.has(event.turn_id)
            ) {
              current.beginAudioStream();
            } else if (
              event.type === 'audio' &&
              event.pcm &&
              event.turn_id &&
              !suppressedAudio.current.has(event.turn_id)
            ) {
              if (!receivedAudio) {
                receivedAudio = true;
                setPhase('questioning');
              }
              current.appendAudio(event.pcm, event.sample_rate!);
            } else if (
              event.type === 'audio_end' &&
              event.turn_id &&
              receivedAudio &&
              !suppressedAudio.current.has(event.turn_id)
            ) {
              current.finishAudioStream();
            } else if ((event.type === 'complete' || event.type === 'deferred') && event.interview) {
              if (event.interview.current_question)
                confirmedTurns.current.add(event.interview.current_question.id);
              itemRef.current = event.interview;
              queryClient.setQueryData(['interview', id], event.interview);
              if (!receivedAudio && !suppressedAudio.current.has(event.interview.current_question?.id || ''))
                spoken.current = '';
            }
          },
          controller.signal,
        );
      } else await api.submit(id, answer.turnId, body, answer.requestKey);
      acknowledgeAnswer(answer);
      if (pending.current === answer) pending.current = null;
      // Do not make the next question wait for unrelated history/account requests.
      void refresh();
    } catch (e) {
      if (streamingRef.current) {
        capture.current?.interrupt();
        spoken.current = '';
      }
      const latest = await api.realtimeDetail(id).catch(() => null);
      if (
        latest &&
        (latest.current_question?.id !== answer.turnId ||
          latest.current_question?.status !== 'WAITING_ANSWER')
      ) {
        if (pending.current === answer) pending.current = null;
        acknowledgeAnswer(answer);
        await refresh();
      } else if (
        retry &&
        latest?.status === 'IN_PROGRESS' &&
        latest.current_question?.id === answer.turnId &&
        capture.current?.active &&
        !closing.current
      ) {
        // An interrupted stream may never have reached the server. Reuse the
        // frozen body and idempotency key once, instead of stranding resume.
        await sleep(250);
        await sendAnswer(answer, false);
      } else {
        setError(e);
        throw e;
      }
    } finally {
      sending.current = false;
      streamingRef.current = false;
      streamAbort.current = null;
      setStreaming(false);
      if (!closing.current && capture.current && pending.current && !answer.committed)
        capture.current.listening = true;
      setRevision((n) => n + 1);
    }
  }
  operation.current = (value, transcript, supplementTo) => {
    if (closing.current) return;
    if (
      pending.current?.committed &&
      sending.current &&
      itemRef.current.current_question?.id === sendingTurn.current
    ) {
      earlySupplement.current = {
        value,
        transcript,
        supplementTo: supplementTo || sendingTurn.current,
      };
      return;
    }
    if (pending.current) {
      if (pending.current.committed) return;
      const answer = pending.current;
      answer.parts.push(value);
      const combined = joinUtterances(answer.parts);
      answer.blob = wavBlob(combined.samples, combined.sampleRate);
      answer.duration = combined.durationMs;
      answer.revision++;
      answer.requestKey = randomUUID();
      answer.assetId = undefined;
      answer.liveTranscript = undefined;
      answer.body = undefined;
      void persistAnswer(answer);
      return;
    }
    const question = itemRef.current.current_question;
    if (
      !question ||
      question.status !== 'WAITING_ANSWER' ||
      (sending.current && question.id === sendingTurn.current) ||
      closing.current
    )
      return;
    const answer = {
      id: randomUUID(),
      turnId: question.id,
      turnNo: question.turn_no,
      requestKey: randomUUID(),
      blob: wavBlob(value.samples, value.sampleRate),
      duration: value.durationMs,
      parts: [value],
      revision: 0,
      committed: false,
      liveTranscript: transcript,
      supplementTo,
      skipQuestion: skipNext.current,
    };
    skipNext.current = false;
    pending.current = answer;
    void persistAnswer(answer);
    submission.current = sending.current
      ? submission.current.then(async () => {
          for (let i = 0; !confirmedTurns.current.has(answer.turnId) && i < 100; i++) {
            const latest = await api.detail(id);
            if (latest.current_question?.id === answer.turnId) {
              confirmedTurns.current.add(answer.turnId);
              break;
            }
            if (
              latest.current_question?.status === 'FAILED' ||
              latest.current_question?.status === 'WAITING_ANSWER'
            ) {
              if (pending.current === answer) pending.current = null;
              const problem = new Error(
                '追问生成曾中断，请根据当前问题重新回答；刚才的声音已保留在整场录制中。',
              );
              setError(problem);
              spoken.current = '';
              setRevision((n) => n + 1);
              throw problem;
            }
            await sleep(300);
          }
          if (!confirmedTurns.current.has(answer.turnId))
            throw new Error('追问确认超时，请重试；整场录制仍在保留。');
          await sendAnswer(answer);
        })
      : sendAnswer(answer);
    void submission.current.catch(() => undefined);
  };
  function activateLiveTranscription(state: LiveAnswer) {
    if (!itemRef.current.conversation_features?.live_transcription || state.awaitingNext || state.channel)
      return;
    state.channel = new LiveTranscription(
      id,
      state.turnId,
      (text, final) => {
        if (live.current !== state) return;
        state.manager?.caption(text, final);
        capture.current?.caption({ ...state.cue, text, final });
      },
      () => {
        if (live.current === state) {
          state.manager?.invalidateTranscript();
          setCaptionFallback(true);
          setInteractionNotice('语音识别正在自动恢复，请正常回答，无需提交。');
        }
      },
      (text, verdict) => {
        if (live.current === state) state.manager?.prediction(text, verdict);
      },
      state.supplementTo,
    );
    for (const bytes of state.queuedPcm) state.channel.push(bytes);
    state.queuedPcm = [];
  }
  async function recoverTranscript(state: LiveAnswer, quietMs: number) {
    const manager = state.manager;
    if (
      !manager?.needsTranscript ||
      state.recovering ||
      quietMs < 2500 ||
      Date.now() < (state.recoveryAt || 0) ||
      live.current !== state ||
      closing.current
    )
      return;
    const audio = capture.current?.snapshotSpeech();
    if (!audio) return;
    const revision = manager.checkpoint();
    state.recovering = true;
    try {
      const blob = wavBlob(audio.samples, audio.sampleRate);
      const ticket = await uploadFile(
        blob,
        {
          filename: `recovery-${randomUUID()}.wav`,
          content_type: 'audio/wav',
          size: blob.size,
          media_type: 'AUDIO',
          interview_id: id,
          turn_id: state.turnId,
          duration_ms: Math.round(audio.durationMs),
        },
        () => undefined,
      );
      if (live.current !== state || closing.current || manager.checkpoint() !== revision) return;
      const result = await api.answerBoundary(id, state.turnId, {
        transcript: '',
        asset_id: ticket.asset_id,
        silence_ms: Math.min(180000, Math.round(quietMs)),
        revision,
        ...(state.supplementTo ? { supplement_to_turn_id: state.supplementTo } : {}),
      });
      if (live.current !== state || closing.current) return;
      if (manager.recover(revision, result)) {
        capture.current?.caption({
          ...state.cue,
          text: result.transcript!,
          final: true,
        });
        setCaptionFallback(false);
        setInteractionNotice('');
      }
    } catch {
      if (live.current === state && !closing.current)
        setInteractionNotice('识别服务正在恢复，回答会保留，请继续自然作答。');
    } finally {
      state.recovering = false;
      state.recoveryAt = Date.now() + 6000;
    }
  }
  function answerImmediately() {
    const current = capture.current,
      question = itemRef.current.current_question;
    if (!current?.active || !question || pausing || closing.current) return;
    questionRequest.current++;
    suppressedAudio.current.add(question.id);
    unheardPreviousTurn.current = undefined;
    current.interrupt();
    current.listening = true;
    setPhase('listening');
    setInteractionNotice('正在聆听，请直接回答。');
  }
  function completeAnswer() {
    const current = capture.current;
    if (!current?.active || sending.current || pausing || closing.current || pending.current) return;
    if (!current.flushSpeech(true)) {
      setError(new Error('暂未收到有效录音，请确认麦克风已开启后再提交。'));
      return;
    }
    setInteractionNotice('');
    setIdleActions(false);
  }
  async function skipQuestion() {
    const current = capture.current,
      question = itemRef.current.current_question;
    if (!current?.active || sending.current || !question || question.status !== 'WAITING_ANSWER') return;
    setIdleActions(false);
    if (current.hasAnswer) {
      skipNext.current = true;
      if (current.flushSpeech(true)) return;
      skipNext.current = false;
    }
    sending.current = true;
    current.listening = false;
    setPhase('processing');
    try {
      await api.submit(
        id,
        question.id,
        { text: '【用户主动跳过本题】', skip_question: true },
        operationKey(`skip:${id}:${question.id}`),
      );
      await refresh();
    } catch (e) {
      setError(e);
      current.listening = true;
      setPhase('listening');
    } finally {
      sending.current = false;
      setRevision((value) => value + 1);
    }
  }
  async function speak(question: Turn, replay = false) {
    const current = capture.current;
    if (!current?.active || closing.current || itemRef.current.status !== 'IN_PROGRESS') return;
    if (replay && current.hasAnswer) {
      setInteractionNotice('当前回答已开始录音，请先提交回答。');
      return;
    }
    if (!replay && spoken.current === question.id) return;
    const sequence = ++questionRequest.current;
    const stillCurrent = () =>
      sequence === questionRequest.current && capture.current === current && current.active &&
      !closing.current && itemRef.current.status === 'IN_PROGRESS' &&
      itemRef.current.current_question?.id === question.id;
    spoken.current = question.id;
    suppressedAudio.current.delete(question.id);
    setError(null);
    setPhase('questioning');
    current.listening = true;
    current.interrupt();
    current.protectQuestion();
    try {
      let media = question.question_audio;
      if (replay && media?.id) media = await api.media(media.id);
      if (!stillCurrent()) return;
      if (!media?.download_url)
        throw new Error('暂未获取到题目语音，可阅读问题直接作答，或点击重听问题。');
      await current.playQuestion(media.download_url);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      if (!stillCurrent()) return;
      current.interrupt();
      idleSince.current = Date.now();
      setPhase('listening');
      setError(e);
    }
  }
  useEffect(() => {
    if (!active || closing.current || !capture.current?.active) return;
    if (pausing) return;
    if (item.status === 'PAUSED') {
      questionRequest.current++;
      capture.current.listening = false;
      capture.current.interrupt();
      setPhase('paused');
      return;
    }
    if (
      sending.current &&
      ((pending.current && !pending.current.committed) || turn?.id === streamedTurn.current)
    )
      return;
    if (processingTurn(turn?.status) || sending.current || turn?.status === 'FAILED') {
      capture.current.listening = item.status === 'IN_PROGRESS' && turn?.status !== 'FAILED';
      if (!sending.current) setPhase('processing');
      return;
    }
    if (item.status === 'IN_PROGRESS' && turn?.status === 'WAITING_ANSWER') {
      capture.current.listening = true;
      const supplement = live.current;
      if (supplement?.awaitingNext && supplement.turnId !== turn.id) {
        supplement.awaitingNext = false;
        supplement.turnId = turn.id;
        supplement.cue.id = `candidate:${turn.id}:${randomUUID()}`;
        suppressedAudio.current.add(turn.id);
        confirmedTurns.current.add(turn.id);
        activateLiveTranscription(supplement);
        setPhase('speaking');
        return;
      }
      confirmedTurns.current.add(turn.id);
      if (!pending.current && spoken.current !== turn.id) void speak(turn);
    }
  }, [active, item.status, turn?.id, turn?.status, revision, pausing, streaming]);
  useEffect(() => {
    if (capture.current) capture.current.showCaptions = captionsVisible;
  }, [captionsVisible]);
  useEffect(() => {
    for (const completed of turns.data?.items || [])
      if (completed.transcript) capture.current?.finalizeCandidate(completed.id, completed.transcript);
  }, [turns.data]);
  async function start() {
    if (!agreed || phase === 'preparing') return;
    setError(null);
    setPhase('preparing');
    closing.current = false;
    endingRequested.current = false;
    allowLeave.current = false;
    spoken.current = '';
    suppressedAudio.current.clear();
    streamedTurn.current = '';
    savedResult.current = null;
    setArchive(null);
    const current = new ConversationCapture(userId, id, mode, {
      onSpeechStart: () => {
        setPhase('speaking');
        setIdleActions(false);
        setInteractionNotice('');
        idleSince.current = Date.now();
        live.current?.channel?.dispose();
        turnManager.current?.dispose();
        const question = itemRef.current.current_question;
        if (!question || closing.current) return;
        const awaitingNext =
          sending.current && pending.current?.committed === true && question.id === sendingTurn.current;
        const supplementTo = awaitingNext
          ? question.id
          : unheardPreviousTurn.current !== question.id
            ? unheardPreviousTurn.current
            : undefined;
        if (supplementTo) {
          switchSample.current = null;
          setInteractionNotice('正在记录你对上一问的补充。');
        }
        suppressedAudio.current.add(question.id);
        const cue: CaptionCue = {
          id: `${awaitingNext ? 'candidate-pending' : 'candidate'}:${question.id}:${randomUUID()}`,
          speaker: 'candidate',
          text: '',
          startMs: Math.max(0, current.elapsedMs - 300),
          endMs: current.elapsedMs,
          final: false,
        };
        const state: LiveAnswer = {
          encoder: null,
          cue,
          turnId: question.id,
          awaitingNext,
          supplementTo,
          queuedPcm: [],
        };
        live.current = state;
        if (itemRef.current.conversation_features?.semantic_turn_completion) {
          state.manager = new InterviewTurnManager(
            (body) =>
              state.awaitingNext
                ? Promise.resolve(null)
                : api.answerBoundary(id, state.turnId, {
                    ...body,
                    ...(state.supplementTo ? { supplement_to_turn_id: state.supplementTo } : {}),
                  }),
            () => {
              if (live.current === state && !closing.current) current.flushSpeech();
            },
            (status) => {
              if (closing.current || live.current !== state) return;
              if (status === 'unavailable')
                setInteractionNotice('正在自动重试回答判断，请继续自然作答，录音会保留。');
              else setPhase(status);
            },
          );
          turnManager.current = state.manager;
        }
        current.caption(cue);
        if (!awaitingNext) activateLiveTranscription(state);
      },
      onSpeechPause: itemRef.current.conversation_features?.semantic_turn_completion
        ? (quietMs) => {
            if (!live.current?.awaitingNext) {
              turnManager.current?.pause(quietMs);
              const state = live.current;
              if (state) void recoverTranscript(state, quietMs);
            }
            if (quietMs >= 400 && quietMs < 550) live.current?.channel?.requestBoundary();
          }
        : undefined,
      onSpeechResume: () => {
        turnManager.current?.resume();
        live.current?.channel?.speechStarted();
        idleSince.current = Date.now();
        setIdleActions(false);
      },
      onVoiceFrame: () => {
        turnManager.current?.activity();
        lastVoiceAt.current = Date.now();
        idleSince.current = Date.now();
      },
      onMicrophoneFrame: (frame, sampleRate) => {
        const state = live.current;
        if (!state) return;
        state.encoder ||= new Pcm16Encoder(sampleRate);
        const bytes = state.encoder.push(frame);
        if (state.channel) state.channel.push(bytes);
        else if (state.awaitingNext) state.queuedPcm.push(bytes);
        state.cue.endMs = current.elapsedMs;
      },
      onUtterance: (value) => {
        turnManager.current?.dispose();
        turnManager.current = null;
        const state = live.current;
        live.current = null;
        operation.current?.(value, state?.channel?.finish(), state?.supplementTo);
      },
      onSpeechDiscarded: () => {
        live.current?.channel?.dispose();
        live.current = null;
        if (!closing.current) setPhase('listening');
      },
      onQuestionStarted: (durationMs) => {
        unheardPreviousTurn.current = undefined;
        const sample = switchSample.current;
        if (sample) {
          switchSample.current = null;
          void api
            .realtimeMetrics(id, [
              {
                sample_id: randomUUID(),
                response_id: sample.responseId,
                turn_id: sample.turnId,
                client: 'WEB',
                event: 'TURN_SWITCH',
                outcome: 'OK',
                duration_ms: Math.min(600000, Math.max(0, Date.now() - sample.endedAt)),
              },
            ])
            .catch(() => undefined);
        }
        const question = itemRef.current.current_question;
        if (closingSpeech.current) {
          current.caption({
            id: `closing:${id}`,
            speaker: 'interviewer',
            text: closingSpeech.current,
            startMs: current.elapsedMs,
            endMs: current.elapsedMs + durationMs,
            final: true,
          });
          return;
        }
        if (question)
          current.caption({
            id: `question:${question.id}`,
            speaker: 'interviewer',
            text: question.question,
            startMs: current.elapsedMs,
            endMs: current.elapsedMs + durationMs,
            final: true,
          });
      },
      onCaption: (cue) => {
        setSubtitle(cue);
        if (cue.speaker === 'candidate' && cue.text && !cue.final) setCaptionFallback(false);
      },
      onQuestionEnded: () => {
        idleSince.current = Date.now();
        if (!closing.current) setPhase('listening');
      },
      onError: setError,
      onCaptureEnded: () => captureEnded.current(),
    });
    capture.current = current;
    current.showCaptions = captionsVisible;
    let startAttempted = false;
    try {
      await current.prepare();
      await api.ensureConsents(mode === 'VIDEO' ? ['MICROPHONE', 'CAMERA'] : ['MICROPHONE']);
      // Start both archives before starting the server interview clock or playing a question.
      await current.start();
      const action = itemRef.current.status === 'READY' ? 'start' : itemRef.current.status === 'PAUSED' ? 'resume' : null;
      if (action) {
        startAttempted = true;
        const transition = api.action(id, action);
        startTransition.current = transition;
        try { await transition; }
        finally { if (startTransition.current === transition) startTransition.current = null; }
      }
      if (!current.active || closing.current || capture.current !== current) return;
      const latest = await api.realtimeDetail(id);
      if (!current.active || closing.current || capture.current !== current) return;
      itemRef.current = latest;
      queryClient.setQueryData(['interview', id], latest);
      if (latest.status !== 'IN_PROGRESS') throw new Error('本场面试已无法继续，请查看面试记录。');
      const stored = await recordingStore.answerDrafts(userId, id).catch(() => []);
      if (!current.active || closing.current || capture.current !== current) return;
      const waiting = latest.current_question;
      for (const draft of stored) {
        if (waiting && (draft.turnNo < waiting.turn_no || (draft.turnId === waiting.id && waiting.status !== 'WAITING_ANSWER')))
          acknowledgeAnswer(draft);
      }
      if (!pending.current && waiting?.status === 'WAITING_ANSWER') {
        pending.current = stored.find((draft) => draft.turnId === waiting.id) || null;
      }
      setRecordedFrom(Date.now());
      setActive(true);
      setPhase('listening');
      setScene(current.scene);
      await refresh();
      const saved = pending.current;
      if (saved) {
        const latest = await api.realtimeDetail(id);
        if (
          latest.current_question?.id === saved.turnId &&
          latest.current_question.status === 'WAITING_ANSWER' &&
          latest.status === 'IN_PROGRESS'
        ) {
          submission.current = sendAnswer(saved);
          await submission.current;
        } else if (
          latest.current_question?.id !== saved.turnId ||
          latest.current_question?.status !== 'WAITING_ANSWER'
        )
          pending.current = null;
      }
    } catch (e) {
      if (current.active) {
        const result = await current.stop(true).catch(() => null);
        if (result) {
          savedResult.current = result;
          setArchive(result);
        } else current.dispose();
      } else current.dispose();
      if (!savedResult.current) capture.current = null;
      setActive(false);
      setPhase('idle');
      if (startAttempted || itemRef.current.status === 'IN_PROGRESS') {
        const latest = await api.realtimeDetail(id).catch(() => null);
        if (latest?.status === 'IN_PROGRESS' || (!latest && itemRef.current.status === 'IN_PROGRESS'))
          await api.action(id, 'pause').catch(() => undefined);
        void refresh();
      }
      setError(
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? new Error(mode === 'VIDEO' ? '未获得录制授权。请允许麦克风和摄像头后重新开始。' : '未获得录制授权。请允许麦克风后重新开始。')
          : e,
      );
    }
  }
  async function stopSession(end: boolean, interrupted = false, reason = 'USER') {
    if (closing.current) return false;
    const current = capture.current;
    if (!current) {
      if (itemRef.current.status === 'IN_PROGRESS') await api.action(id, 'pause');
      allowLeave.current = true;
      await refresh();
      return true;
    }
    if (!current.active && !savedResult.current) {
      current.dispose();
      capture.current = null;
      if (itemRef.current.status === 'IN_PROGRESS') await api.action(id, 'pause');
      setPhase('idle');
      return true;
    }
    endingRequested.current = end;
    questionRequest.current++;
    current.flushSpeech(true);
    live.current?.channel?.dispose();
    live.current = null;
    closing.current = true;
    streamAbort.current?.abort();
    current.listening = false;
    current.interrupt();
    setPhase('saving');
    setError(null);
    try {
      await startTransition.current?.catch(() => undefined);
      let result = savedResult.current;
      if (!end && !result) {
        result = await current.stop(interrupted);
        savedResult.current = result;
        setArchive(result);
        setActive(false);
      }
      if (pending.current && !sending.current) {
        const latest = await api.realtimeDetail(id);
        if (latest.current_question?.id !== pending.current.turnId || latest.current_question.status !== 'WAITING_ANSWER') {
          acknowledgeAnswer(pending.current);
          pending.current = null;
          submission.current = Promise.resolve();
        } else if (!end && latest.status === 'PAUSED') {
          if (!(await persistAnswer(pending.current))) throw new Error('暂未安全保存本轮录音，请保持页面打开。');
          submission.current = Promise.resolve();
        } else {
          if (latest.status === 'PAUSED' && end) await api.action(id, 'resume');
          submission.current = sendAnswer(pending.current);
        }
      }
      try {
        await submission.current;
      } catch (failure) {
        // A safe local answer can be resumed later. Leaving should not depend
        // on a successful model or submission request after it was saved.
        if (end || !pending.current || !(await persistAnswer(pending.current))) throw failure;
        submission.current = Promise.resolve();
      }
      let latest = await api.detail(id);
      if (!end && latest.status === 'IN_PROGRESS') {
        await api.action(id, 'pause');
        latest = await api.detail(id);
      }
      for (let i = 0; end && processingTurn(latest.current_question?.status) && i < 90; i++) {
        await sleep(1000);
        latest = await api.detail(id);
      }
      if (end && (processingTurn(latest.current_question?.status) || latest.current_question?.status === 'FAILED'))
        throw new Error('最后一段回答尚未处理完成。整场记录已保留，请重试处理后再生成报告。');
      if (end) {
        if (['IN_PROGRESS', 'PAUSED'].includes(latest.status)) {
          const scope = `conversation-finish:${id}:${reason}`;
          await api.action(id, 'finish', operationKey(scope), { reason });
          completeOperation(scope);
          latest = await api.detail(id);
        }
        if (!result && ['FINISHING', 'COMPLETED', 'REPORT_FAILED'].includes(latest.status)) {
          closingSpeech.current = latest.closing_message || closingMessage(latest.config.language);
          setPhase('closing');
          current.caption({
            id: `closing:${id}`,
            speaker: 'interviewer',
            text: closingSpeech.current,
            startMs: current.elapsedMs,
            endMs: current.elapsedMs + 20000,
            final: true,
          });
          try {
            if (latest.closing_audio?.download_url)
              await current.playQuestion(latest.closing_audio.download_url, true);
            else await sleep(4500);
          } catch {
            await sleep(2500);
          }
          closingSpeech.current = '';
        }
      }
      result ||= await current.stop(interrupted);
      savedResult.current = result;
      setArchive(result);
      setActive(false);
      setPhase('saving');
      const finalTurns = await api.turns(id);
      for (const completed of finalTurns.items)
        if (completed.transcript) current.finalizeCandidate(completed.id, completed.transcript);
      result.captions = result.session.captions?.length ? captionsVtt(result.session.captions) : undefined;
      await recordingStore.save(result.session).catch(() => undefined);
      let uploaded = false;
      try {
        await uploadSession(result, setProgress);
        uploaded = true;
        await queryClient.invalidateQueries({
          queryKey: ['session-media', id],
        });
      } catch (e) {
        setError(
          new Error(
            `整场记录已保存在当前浏览器，后端保存失败：${e instanceof Error ? e.message : '请稍后重试'}`,
          ),
        );
      }
      if (!result.persisted && !uploaded)
        throw new Error('本地备份与后端保存均未成功，请先下载录制文件，保持本页面打开。');
      if (end) {
        setPhase('stopped');
        closing.current = false;
        allowLeave.current = true;
        await refresh();
        navigate(latest.status === 'CANCELLED' ? '/history' : `/interviews/${id}/report`, { replace: true });
      } else {
        setPhase('stopped');
        closing.current = false;
        await refresh();
        setRevision((n) => n + 1);
      }
      return true;
    } catch (e) {
      if (current.active) {
        const backup = await current.stop(true).catch(() => null);
        if (backup) {
          savedResult.current = backup;
          setArchive(backup);
        }
      }
      closingSpeech.current = '';
      endingRequested.current = false;
      // Saving can fail while an answer is uploading. Stop the server clock too;
      // retain the in-memory answer for the next resume or explicit retry.
      const latest = await api.realtimeDetail(id).catch(() => null);
      if (latest?.status === 'IN_PROGRESS') await api.action(id, 'pause').catch(() => undefined);
      void refresh();
      setError(e);
      setPhase('stopped');
      setActive(false);
      closing.current = false;
      return false;
    }
  }
  captureEnded.current = () => {
    setError(new Error('麦克风或摄像头已结束，正在保存中断前的录制。'));
    void stopSession(false, true);
  };
  const seconds = remainingSeconds(item, detail.dataUpdatedAt, now);
  useEffect(() => {
    if (
      active &&
      !closing.current &&
      (['FINISHING', 'COMPLETED', 'REPORT_FAILED', 'CANCELLED'].includes(item.status) || seconds === 0)
    )
      void stopSession(true, false, seconds === 0 ? 'TIME_LIMIT' : 'USER');
    else if (!active && !capture.current && ['FINISHING', 'COMPLETED', 'REPORT_FAILED'].includes(item.status))
      navigate(`/interviews/${id}/report`, { replace: true });
  }, [active, item.status, seconds]);
  async function pause() {
    if (pausing || closing.current) return;
    setPausing(true);
    setError(null);
    try {
      questionRequest.current++;
      capture.current?.interrupt();
      if (itemRef.current.status === 'IN_PROGRESS') {
        capture.current?.flushSpeech(true);
        live.current?.channel?.dispose();
        live.current = null;
        if (capture.current) capture.current.listening = false;
        await submission.current.catch(() => undefined);
        if (itemRef.current.status === 'IN_PROGRESS') await api.action(id, 'pause');
      } else {
        spoken.current = '';
        await api.action(id, 'resume');
        if (pending.current) {
          const latest = await api.realtimeDetail(id);
          if (
            latest.current_question?.id === pending.current.turnId &&
            latest.current_question.status === 'WAITING_ANSWER'
          ) {
            submission.current = sendAnswer(pending.current);
            await submission.current;
          } else pending.current = null;
        }
      }
      await refresh();
    } finally {
      setPausing(false);
      setRevision((value) => value + 1);
    }
  }
  const failedTask = turn?.status === 'FAILED' || task.data?.status === 'FAILED';
  return (
    <div className="conversation-room">
      <InterviewLifetime item={item} />
      <div className="room-top">
        <div>
          <Link className="back-link" to="/history">
            <ArrowLeft size={14} />
            我的面试
          </Link>
          <h1>
            {item.job_title}
            <span className="room-mode">
              <ModeIcon mode={mode} size={14} />
              {modeLabels[mode]} · 连续对话
            </span>
          </h1>
        </div>
        <div className="room-timer">
          <strong>
            <Clock3 size={18} />
            {formatClock(seconds)}
          </strong>
          <small>面试剩余时间</small>
        </div>
      </div>
      <div className="conversation-layout">
        <section className="panel conversation-stage">
          <div className="conversation-stage-heading">
            <span className="inline">
              <AudioLines size={17} />
              天天AI面试
            </span>
            {active && (
              <span className="continuous-recording">
                <i />
                全程录制 {formatClock(Math.floor((now - recordedFrom) / 1000))}
              </span>
            )}
          </div>
          <div className="conversation-question">
            <span>
              <Volume2 size={15} />
              {turn?.turn_type === 'FOLLOW_UP' ? '面试官追问' : '面试官提问'}
            </span>
            <p>{turn?.question || '正在准备你的专属面试问题…'}</p>
            {active && item.status === 'IN_PROGRESS' && turn?.status === 'WAITING_ANSWER' && (
              <button
                className="text-link"
                disabled={phase === 'speaking' || sending.current || !!pending.current || pausing}
                onClick={() => {
                  if (turn) void speak(turn, true);
                }}
              >
                <RotateCcw size={13} />
                重听问题
              </button>
            )}
          </div>
          <div className="live-caption-heading">
            <span>实时字幕</span>
            <button
              type="button"
              className="text-link"
              aria-pressed={captionsVisible}
              onClick={() => setCaptionsVisible((value) => !value)}
            >
              {captionsVisible ? '关闭字幕' : '显示字幕'}
            </button>
          </div>
          {captionsVisible && (
            <div className="live-captions" role="log" aria-label="实时字幕" aria-live="polite">
              <strong>{subtitle?.speaker === 'candidate' ? '我' : '面试官'}</strong>
              <p>
                {subtitle?.text || (phase === 'speaking' ? '正在识别你的回答…' : '开始后自动显示双方字幕')}
              </p>
              {subtitle?.speaker === 'candidate' && !subtitle.final && <small>识别中</small>}
            </div>
          )}
          {captionsVisible &&
            active &&
            (captionFallback || !item.conversation_features?.live_transcription) && (
              <p className="caption-fallback-note">转写完成后补全字幕。</p>
            )}
          <div className={`conversation-visual phase-${phase} ${mode === 'VIDEO' ? 'with-scene' : ''}`}>
            {mode === 'VIDEO' ? (
              <InterviewScene canvas={scene} />
            ) : (
              <div className="conversation-orb">
                <ProductLogo alt="天天AI面试" />
              </div>
            )}
            <h2>{labels[phase]}</h2>
            <p>
              {active
                ? phase === 'questioning'
                  ? '面试官播报结束后将自动聆听，您也可以提前开始回答。'
                  : '直接开口回答，系统根据表达内容接续提问；停顿时可以继续思考。'
                : mode === 'VIDEO'
                  ? '视频对话 · 全程录制双方画面与声音'
                  : '语音对话 · 全程录制双方声音'}
            </p>
          </div>
          {detail.isRefetchError && (
            <div className="info-banner" role="status">连接暂时不稳定，录制仍会保留。正在尝试恢复面试进度。</div>
          )}
          {active && interactionNotice && (
            <div className="info-banner" role="status">
              {interactionNotice}
            </div>
          )}
          {active && phase === 'questioning' && (
            <div className="conversation-boundary-actions">
              <p>播报结束后自动聆听，您也可以提前开始回答。</p>
              <button type="button" className="btn secondary" disabled={pausing} onClick={answerImmediately}>
                停止播报，立即回答
              </button>
            </div>
          )}
          {active && ['listening', 'speaking', 'thinking'].includes(phase) && (
            <div className="conversation-boundary-actions">
              <button
                className="btn primary"
                disabled={pausing || sending.current || !!pending.current}
                onClick={completeAnswer}
              >
                回答完毕，提交答案
              </button>
            </div>
          )}
          {active && idleActions && ['listening', 'thinking'].includes(phase) && (
            <div className="conversation-boundary-actions">
              <button className="btn secondary" onClick={() => void skipQuestion()}>
                跳过本题
              </button>
              <button
                className="btn secondary"
                onClick={() => {
                  turnManager.current?.hold();
                  idleSince.current = Date.now();
                  setIdleActions(false);
                  setInteractionNotice('好的，请继续思考。');
                }}
              >
                继续思考
              </button>
            </div>
          )}
          {!active &&
            phase !== 'saving' &&
            !memoryAtRisk() &&
            ['READY', 'IN_PROGRESS', 'PAUSED'].includes(item.status) && (
              <div className="continuous-setup">
                <label className="agreement">
                  <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                  <span>
                    我同意全程录制麦克风
                    {mode === 'VIDEO' ? '和完整分屏摄像头画面' : ''}
                    ，用于本次面试训练和回放。
                  </span>
                </label>
                <button
                  className="btn primary"
                  disabled={!agreed || phase === 'preparing'}
                  onClick={() => void start()}
                >
                  {phase === 'preparing' ? <LoaderCircle className="spin" size={17} /> : <Play size={17} />}
                  {phase === 'preparing'
                    ? '正在准备…'
                    : item.status === 'READY'
                      ? '开始面试并全程录制'
                      : '重新授权并继续面试'}
                </button>
                <p>{mode === 'VIDEO' ? '需允许浏览器使用麦克风和摄像头。' : '需允许浏览器使用麦克风。'}</p>
              </div>
            )}
          {item.status === 'PREPARING' && <Loading label="正在生成问题和面试官语音…" />}
          {item.status === 'FAILED' && (
            <button className="btn primary" onClick={() => void api.action(id, 'retry').then(refresh)}>
              <RotateCcw size={16} />
              重试准备
            </button>
          )}
          {error !== null && <ErrorState error={error} />}
          {active && item.status === 'IN_PROGRESS' && pending.current && !sending.current && (
            <button
              className="btn secondary"
              onClick={() => {
                submission.current = sendAnswer(pending.current!);
                void submission.current.catch(() => undefined);
              }}
            >
              <RotateCcw size={15} />
              重试这段回答
            </button>
          )}
          {failedTask && turn?.task_id && (
            <button
              className="btn secondary"
              onClick={async () => {
                try {
                  await api.retryTask(turn.task_id!);
                  await task.refetch();
                  await refresh();
                } catch (e) {
                  setError(e);
                }
              }}
            >
              <RotateCcw size={15} />
              重试分析回答
            </button>
          )}
          {phase === 'saving' && (
            <div className="state-block">
              <LoaderCircle className="spin" size={23} />
              <p>正在保存整场录制 {progress}% · 请保持页面打开</p>
            </div>
          )}
          {active && (
            <div className="conversation-controls">
              <button
                className="btn secondary"
                disabled={phase === 'saving' || pausing}
                onClick={() => void pause().catch(setError)}
              >
                {item.status === 'PAUSED' ? <Play size={15} /> : <Pause size={15} />}
                {item.status === 'PAUSED' ? '继续对话' : '暂停对话'}
              </button>
              <button
                className="btn danger"
                disabled={phase === 'saving' || pausing}
                onClick={() => void stopSession(true)}
              >
                <Square size={14} />
                结束面试并保存
              </button>
            </div>
          )}
          {archive && phase !== 'saving' && ['IN_PROGRESS', 'PAUSED', 'FINISHING', 'COMPLETED', 'REPORT_FAILED'].includes(item.status) && (
            <div className="conversation-controls">
              <button className="btn primary" onClick={() => void stopSession(true)}>
                <Check size={15} />
                继续生成报告
              </button>
              {archive.persisted && ['FINISHING', 'COMPLETED', 'REPORT_FAILED'].includes(item.status) && (
                <Link className="btn secondary" to={`/interviews/${id}/report`}>
                  查看报告与回放
                </Link>
              )}
            </div>
          )}
        </section>
        <aside className="conversation-aside">
          <details className="panel conversation-guide copy-details">
            <summary>对话提示</summary>

            <div>
              <Mic size={18} />
              <span>
                <strong>自动聆听</strong>
                <small>播报结束后直接作答，也可以点击停止播报提前回答。</small>
              </span>
            </div>
            <div>
              <AudioLines size={18} />
              <span>
                <strong>自动接续对话</strong>
                <small>表达完整后自动接续，思考时可主动继续思考或提交。</small>
              </span>
            </div>
            <div>
              <Monitor size={18} />
              <span>
                <strong>完整保留现场</strong>
                <small>
                  {mode === 'VIDEO' ? '一整段双方录音 + 完整分屏录像' : '从开场到结束的一整段双方录音'}
                </small>
              </span>
            </div>
            <p>建议佩戴耳机，减少回声。</p>
          </details>
          <section className="panel conversation-transcript">
            <h3>
              对话记录 <span>{turns.data?.items.filter((t) => t.status === 'COMPLETED').length || 0} 轮</span>
            </h3>
            {turns.data?.items
              .filter((t) => t.status === 'COMPLETED')
              .map((t) => (
                <div key={t.id}>
                  <strong>面试官</strong>
                  <p>{t.question}</p>
                  <strong>你的回答</strong>
                  <p>{t.transcript || '转写中…'}</p>
                </div>
              ))}
          </section>
        </aside>
      </div>
      {!active && phase !== 'saving' && (
        <SessionReplay
          key={`${id}-${revision}-${archive?.session.id || ''}`}
          interviewId={id}
          capture={archive}
        />
      )}
      <p className="room-footer-note">
        <ShieldCheck size={13} />
        暂停对话仍会录制；刷新会中断录制。
      </p>
    </div>
  );
}
