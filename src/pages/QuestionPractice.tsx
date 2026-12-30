import { useErrorToast } from '../components/common/useErrorToast';
import AIContentNotice from '../components/common/AIContentNotice';
import { useEffect, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import { useLeaveConfirmation } from '../features/interviews/useLeaveConfirmation';
import { App, Modal } from 'antd';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Lightbulb,
  Mic,
  Send,
  Target,
  RotateCcw,
  LoaderCircle,
  Square,
  Volume2,
  Pause,
} from 'lucide-react';
import { PageHeading, ErrorState, Loading } from '../components/common/ui';
import Recorder from '../features/media/Recorder';
import PracticeConversation from '../features/questions/PracticeConversation';
import PracticeReview from '../features/questions/PracticeReview';
import { practiceApi } from '../services/practice';
import { ApiError, completeOperation, operationKey } from '../services/client';
import { VipUpgradeModal } from '../features/billing/VipUpgrade';
import { randomUUID } from '../utils/uuid';
import { useSession } from '../stores/session';
import { userStorageKey } from '../utils/userStorageKey';
import { useQuestionAudio } from '../features/questions/useQuestionAudio';
import { clearPracticeDraft, practiceDraftKey, readPracticeDraft, writePracticeDraft, type PracticeDraft } from '../features/questions/draft';
import type { PracticeSession } from '../features/questions/types';
import '../styles/question-practice.css';
import ExperienceFeedback from '../features/feedback/ExperienceFeedback';
import {
  appendPracticeTranscript,
  MAX_PRACTICE_ANSWER_LENGTH,
  PRACTICE_CLOSING_MESSAGE,
} from '../features/questions/answer';

export default function QuestionPractice() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const uid = useSession((s) => s.user?.id);
  const owner = useSession((s) => userStorageKey(s.user));
  const { modal } = App.useApp();
  const queryClient = useQueryClient();
  const session = useQuery({
    queryKey: ['practice-session', uid, id],
    queryFn: () => practiceApi.session(id),
    enabled: !!id,
    refetchInterval: (query) =>
      query.state.data?.status === 'FINISHING' ? 1500 : false,
  });
  const row = session.data;
  useErrorToast(row?.status === 'REPORT_FAILED' ? '报告生成失败，请重试，已提交的回答已保存。' : null);
  const current = row?.rounds.find((round) => round.answer === null);
  const [text, setText] = useState('');
  const textRef = useRef('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceUploading, setVoiceUploading] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const transcriptRef = useRef('');
  const [voiceDirty, setVoiceDirty] = useState(false);
  const [voiceError, setVoiceError] = useState<unknown>(null);
  const [busy, setBusy] = useState('');
  const busyRef = useRef('');
  const [error, setError] = useState<unknown>(null);
  const [vipOpen, setVipOpen] = useState(false);
  const attempt = useRef<PracticeDraft['attempt']>(null);
  const draftKey = practiceDraftKey(owner, id);
  const round = row?.status === 'IN_PROGRESS' ? current?.round_no : undefined;
  const scope = round ? `${draftKey}.${round}` : '';
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const blocker = useBlocker(voiceDirty || voiceUploading);
  useLeaveConfirmation(blocker, async () => {}, {
    title: '离开当前真题实操？', content: '本段录音尚未完成转写，离开后需要重新录制。已输入的文字会保留。',
    okText: '确认离开', cancelText: '继续作答',
  });
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (voiceDirty || voiceUploading) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [voiceDirty, voiceUploading]);
  const speech = useQuestionAudio(id, voiceOpen || !!busy);
  useErrorToast(speech.error?.message);
  useEffect(() => {
    const saved = round ? readPracticeDraft(draftKey, round) : { text: '', transcript: '', attempt: null };
    if (!round && row && row.status !== 'IN_PROGRESS') clearPracticeDraft(draftKey);
    textRef.current = saved.text;
    transcriptRef.current = saved.transcript;
    attempt.current = saved.attempt;
    setText(saved.text);
    setVoiceOpen(false);
    setVoiceDirty(false);
    setVoiceTranscript(saved.transcript);
    setVoiceError(null);
  }, [draftKey, round, row?.status]);
  function markBusy(value: string) { busyRef.current = value; setBusy(value); }
  function saveDraft() {
    if (round && currentScope.current === scope)
      writePracticeDraft(draftKey, { round, text: textRef.current, transcript: transcriptRef.current, attempt: attempt.current });
  }
  async function accept(result: PracticeSession) {
    queryClient.setQueryData(['practice-session', uid, id], result);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['practice-history', uid] }),
      queryClient.invalidateQueries({ queryKey: ['practice-quota', uid] }),
    ]);
  }
  function changeText(value: string) {
    textRef.current = value;
    setText(value);
    saveDraft();
  }
  async function submit(endSession = false) {
    if (busyRef.current || !current || voiceOpen || voiceUploading || transcriptRef.current || !textRef.current.trim()) return;
    const body = {
      round_no: current.round_no,
      text: textRef.current.trim(),
      mode: 'TEXT' as const,
      end_session: endSession,
    };
    const payload = JSON.stringify(body);
    if (attempt.current?.payload !== payload)
      attempt.current = { payload, key: randomUUID() };
    saveDraft();
    markBusy(endSession ? 'finish' : 'answer');
    setError(null);
    try {
      const result = await practiceApi.answer(id, body, attempt.current.key);
      clearPracticeDraft(draftKey, body.round_no);
      if (mounted.current && currentScope.current === scope) attempt.current = null;
      await accept(result);
    } catch (failure) {
      if (mounted.current && currentScope.current === scope) setError(failure);
      // A lost response may already have advanced the round. Query before retrying.
      const latest = await practiceApi.session(id).catch(() => null);
      if (latest && (latest.status !== 'IN_PROGRESS' || latest.rounds.find((item) => item.answer === null)?.round_no !== body.round_no)) {
        clearPracticeDraft(draftKey, body.round_no);
        await accept(latest);
      }
    } finally {
      if (mounted.current) markBusy('');
    }
  }
  async function finish() {
    if (busyRef.current || voiceOpen || voiceUploading || transcriptRef.current) return;
    if (current && textRef.current.trim()) {
      await submit(true);
      return;
    }
    if (!row?.rounds.some((round) => round.answer)) return;
    const scope = `practice-finish:${uid}:${id}`;
    markBusy('finish');
    setError(null);
    try {
      await accept(await practiceApi.finish(id, operationKey(scope)));
      clearPracticeDraft(draftKey);
      completeOperation(scope);
    } catch (failure) {
      setError(failure);
    } finally {
      if (mounted.current) markBusy('');
    }
  }
  function appendVoice(transcript: string) {
    if (!mounted.current || currentScope.current !== scope || !round) return;
    try {
      const combined = appendPracticeTranscript(textRef.current, transcript);
      transcriptRef.current = '';
      setVoiceTranscript('');
      changeText(combined);
      setVoiceError(null);
      setVoiceOpen(false);
      setVoiceDirty(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    } catch (failure) {
      transcriptRef.current = transcript;
      setVoiceTranscript(transcript);
      setVoiceError(failure);
      setVoiceDirty(false);
      saveDraft();
    }
  }
  function closeRecorder() {
    if (voiceUploading || busyRef.current === 'asr') return;
    if (voiceDirty) {
      modal.confirm({ title: '关闭语音输入？', content: '本段录音尚未完成转写，关闭后需要重新录制。',
        okText: '关闭录音', cancelText: '继续录音', onOk: () => { setVoiceDirty(false); setVoiceOpen(false); } });
    } else setVoiceOpen(false);
  }
  function discardTranscript() {
    modal.confirm({ title: '放弃这段待追加的转写？', content: '原有文字回答会保留。', okText: '放弃转写', cancelText: '继续编辑',
      onOk: () => { transcriptRef.current = ''; setVoiceTranscript(''); setVoiceError(null); saveDraft(); setVoiceOpen(false); } });
  }
  async function transcribe(assetId: string) {
    if (!current) return;
    const operationScope = `practice-asr:${uid}:${id}:${assetId}`;
    markBusy('asr');
    setError(null);
    try {
      const result = await practiceApi.transcribe(
        id,
        current.round_no,
        assetId,
        operationKey(operationScope),
      );
      completeOperation(operationScope);
      if (mounted.current && currentScope.current === scope) appendVoice(result.text);
    } catch (failure) {
      if (mounted.current && currentScope.current === scope) setVoiceError(failure);
      throw failure;
    } finally {
      if (mounted.current) markBusy('');
    }
  }
  async function again() {
    if (!row || !row.position_code) {
      navigate('/question-bank');
      return;
    }
    const scope = `practice-again:${uid}:${id}`;
    markBusy('again');
    setError(null);
    try {
      const next = await practiceApi.start(
        row.company_id,
        row.question_id,
        row.position_code,
        operationKey(scope),
        true,
      );
      completeOperation(scope);
      await queryClient.invalidateQueries({
        queryKey: ['practice-history', uid],
      });
      navigate(`/question-bank/practice/${next.id}`);
    } catch (failure) {
      if (
        failure instanceof ApiError &&
        ['QUESTION_VIP_REQUIRED', 'QUESTION_UNLOCK_REQUIRED'].includes(
          failure.code,
        )
      )
        setVipOpen(true);
      else setError(failure);
    } finally {
      if (mounted.current) markBusy('');
    }
  }
  async function reportAction(kind: 'retry' | 'regenerate') {
    const scope = `practice-report-${kind}:${uid}:${id}`;
    markBusy(kind);
    setError(null);
    try {
      await accept(
        await (kind === 'retry'
          ? practiceApi.retryReport(id, operationKey(scope))
          : practiceApi.regenerateReport(id, operationKey(scope))),
      );
      completeOperation(scope);
    } catch (failure) {
      setError(failure);
    } finally {
      if (mounted.current) markBusy('');
    }
  }
  return (
    <div
      className={`question-practice-page ${row?.report ? 'has-review' : ''}`}
    >
      {row && (row.report || row.rounds.some((round) => round.round_no > 1 && !!round.question) || row.status === 'FINISHING' || ['answer', 'finish'].includes(busy)) && <AIContentNotice />}
      <Link to="/question-bank" className="practice-back">
        <ArrowLeft size={16} />
        返回公司题库
      </Link>
      <PageHeading

        title={row ? `${row.company.name} · 真题实操` : '真题实操'}
      />
      <ErrorState error={error || session.error} />
      <VipUpgradeModal open={vipOpen} onClose={() => setVipOpen(false)} />
      <ExperienceFeedback
        type="PRACTICE"
        id={id}
        ready={
          !!row &&
          ['COMPLETED', 'REPORT_FAILED'].includes(row.status) && speech.playing !== 'closing' && speech.loading !== 'closing'
        }
      />
      {session.isLoading ? (
        <Loading label="正在打开你的实操练习…" />
      ) : (
        row && (
          <>
            <section className="panel practice-original-question">
              <span className="practice-kicker">
                <Target size={16} />
                本次面试题
              </span>
              <h2>{row.question.question_text}</h2>
              <div className="practice-original-meta">
                <span>最多 {row.max_rounds} 轮 · 首问及追问</span>
              </div>
            </section>
            {row.status !== 'IN_PROGRESS' && (
              <section className="panel practice-closing-message" aria-label="AI 面试官结束语">
                <strong>天天AI面试官 · 结束语</strong>
                <p>{row.closing_message || PRACTICE_CLOSING_MESSAGE}</p>
                <button className="btn secondary small" disabled={speech.loading !== null || !!busy} onClick={() => void speech.toggle('closing')}>
                  {speech.loading === 'closing' ? <LoaderCircle className="spin" size={16} /> : speech.playing === 'closing' ? <Pause size={16} /> : <Volume2 size={16} />}
                  {speech.playing === 'closing' ? '暂停结束语' : '播放结束语'}
                </button>
              </section>
            )}
            {row.report && (
              <PracticeReview
                row={row}
                sessionId={id}
                busy={busy}
                onAgain={() => void again()}
                onRegenerate={() => void reportAction('regenerate')}
              />
            )}
            <div
              className={`practice-room-grid ${row.status !== 'IN_PROGRESS' ? 'is-ended' : ''}`}
            >
              <section
                className={`panel practice-dialogue ${row.status !== 'IN_PROGRESS' ? 'is-ended' : ''}`}
                aria-label="单题作答与追问"
              >
                {row.status === 'IN_PROGRESS' ? (
                  <>
                    <div className="practice-list-heading">
                      <h2>和 天天AI面试过一遍</h2>
                      <span>
                        已回答{' '}
                        {row.rounds.filter((round) => round.answer).length} /{' '}
                        {row.max_rounds} 轮
                      </span>
                    </div>
                    <PracticeConversation
                      rounds={row.rounds}
                      speech={speech}
                    />
                  </>
                ) : (
                  <details className="practice-conversation-history">
                    <summary>
                      <span>查看本次作答记录</span>
                      <small>
                        已回答{' '}
                        {row.rounds.filter((round) => round.answer).length} 轮
                      </small>
                    </summary>
                    <PracticeConversation
                      rounds={row.rounds}
                      speech={speech}
                    />
                  </details>
                )}
                {row.status === 'IN_PROGRESS' && current && (
                  <div className="practice-answer-box">
                    <label
                      className="practice-input-label"
                      htmlFor="practice-answer"
                    >
                      第 {current.round_no} 轮回答
                    </label>
                    <div className="practice-editor">
                      <textarea
                        ref={inputRef}
                        id="practice-answer"
                        value={text}
                        disabled={!!busy || voiceUploading}
                        maxLength={MAX_PRACTICE_ANSWER_LENGTH}
                        rows={8}
                        onChange={(event) => changeText(event.target.value)}
                        placeholder="输入回答，或点击麦克风语音输入…"
                      />
                      {row.voice_enabled && (
                        <button
                          type="button"
                          className="practice-voice-trigger"
                          aria-label="语音输入"
                          title="录音并转成文字"
                          disabled={!!busy || voiceUploading}
                          onClick={() => setVoiceOpen(true)}
                        >
                          <Mic size={21} />
                        </button>
                      )}
                    </div>
                    {!!voiceTranscript && !voiceOpen && (
                      <div className="info-banner">有一段语音转写尚未追加，精简文字后可继续追加。<button className="text-link" onClick={() => setVoiceOpen(true)}>查看保留的转写</button></div>
                    )}
                    <div className="practice-answer-footer">
                      <span>
                        {text.length} / {MAX_PRACTICE_ANSWER_LENGTH}
                      </span>
                      <div className="practice-answer-actions">
                        <button
                          className="btn primary"
                          disabled={!!busy || voiceUploading || !!voiceTranscript || !text.trim()}
                          onClick={() => void submit()}
                        >
                          <Send size={16} />
                          {busy === 'answer'
                            ? 'AI 正在处理…'
                            : current.round_no >= row.max_rounds
                              ? '提交并查看评分'
                              : '提交，继续追问'}
                        </button>
                        <button
                          className="btn practice-end-answer"
                          disabled={
                            !!busy ||
                            voiceUploading ||
                            !!voiceTranscript ||
                            (!text.trim() &&
                              !row.rounds.some((round) => round.answer))
                          }
                          onClick={() => modal.confirm({ title: '结束本题作答？', content: '将根据已提交及当前输入的回答生成复盘报告。', okText: '结束作答', cancelText: '继续回答', onOk: () => finish() })}
                        >
                          <Square size={14} fill="currentColor" />
                          {busy === 'finish' ? '正在保存…' : '结束作答'}
                        </button>
                      </div>
                    </div>
                    <p className="practice-answer-hint">
                      结束时保存当前回答并生成复盘。
                    </p>
                    <Modal
                      open={voiceOpen}
                      title="语音输入"
                      footer={null}
                      width={560}
                      centered
                      destroyOnHidden
                      closable={!voiceUploading && busy !== 'asr'}
                      maskClosable={!voiceUploading && busy !== 'asr'}
                      keyboard={!voiceUploading && busy !== 'asr'}
                      onCancel={closeRecorder}
                    >
                      <p className="practice-voice-description">
                        录音时实时显示识别文字，停止后追加到回答，可编辑后提交。
                      </p>
                      {voiceTranscript ? (
                        <div className="practice-voice-overflow">
                          <ErrorState error={voiceError} />
                          <label htmlFor="practice-voice-transcript">
                            已保留的语音转写
                          </label>
                          <textarea
                            id="practice-voice-transcript"
                            readOnly
                            value={voiceTranscript}
                            rows={6}
                          />
                          <p>可先关闭此窗口，精简原有回答后再追加。</p>
                          <button
                            className="btn primary"
                            disabled={
                              (
                                text +
                                (text && !text.endsWith('\n') ? '\n' : '') +
                                voiceTranscript.trim()
                              ).length > MAX_PRACTICE_ANSWER_LENGTH
                            }
                            onClick={() => appendVoice(voiceTranscript)}
                          >
                            追加到回答
                          </button>
                          <button className="btn secondary" onClick={discardTranscript}>放弃本段转写</button>
                        </div>
                      ) : (
                        <Recorder
                          key={current.round_no}
                          mode="VOICE"
                          practiceId={id}
                          liveRound={current.round_no}
                          onLiveTranscript={appendVoice}
                          turnId={`${id}-${current.round_no}`}
                          disabled={busy === 'asr'}
                          onDirty={setVoiceDirty}
                          onUploaded={transcribe}
                          autoUpload
                          onUploadingChange={setVoiceUploading}
                        />
                      )}
                      {busy === 'asr' && (
                        <p className="practice-processing" role="status">
                          正在转成文字，完成后自动追加到回答。
                        </p>
                      )}
                    </Modal>
                    {!!busy && (
                      <p className="practice-processing" role="status">
                        {busy === 'asr'
                          ? '正在将录音转成文字…'
                          : busy === 'finish'
                            ? '正在保存回答并安排复盘…'
                            : '正在分析回答…'}
                      </p>
                    )}
                  </div>
                )}
              </section>
              {row.status === 'IN_PROGRESS' && (
                <details className="practice-guide panel copy-details"><summary>答题提示</summary>
                  <span className="practice-guide-icon">
                    <Lightbulb size={24} />
                  </span>

                  <ol>
                    <li>先解释问题和关键约束。</li>
                    <li>给出方案，并说明为什么。</li>
                    <li>补充边界、取舍与验证结果。</li>
                  </ol>
                  <p>
                    最多 {row.max_rounds} 轮，可使用语音输入。
                  </p>
                  <Link to="/question-bank">
                    看看其他公司的题
                    <ArrowRight size={14} />
                  </Link>
                </details>
              )}
            </div>
            {row.status === 'FINISHING' && (
              <div className="practice-report-progress" role="status">
                <LoaderCircle size={27} className="spin" />
                <div>
                  <h3>正在生成复盘…</h3>
                  <p>
                    {row.report_task?.status === 'RETRYING'
                      ? 'AI 服务短暂繁忙，正在自动重试。'
                      : '回答已保存。'}
                    可离开页面，稍后查看。
                  </p>
                </div>
              </div>
            )}
            {row.status === 'REPORT_FAILED' && (
              <div className="practice-report-progress is-failed" role="alert">
                <RotateCcw size={25} />
                <div>
                  <h3>生成失败，回答已保存</h3>
                  <p>重试不会重复扣除次数。</p>
                </div>
                <button
                  className="btn secondary"
                  disabled={!!busy}
                  onClick={() => void reportAction('retry')}
                >
                  重试生成复盘
                </button>
              </div>
            )}
          </>
        )
      )}
    </div>
  );
}
