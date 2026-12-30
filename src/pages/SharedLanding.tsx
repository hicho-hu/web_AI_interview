import { ErrorState } from '../components/common/ui';
import AIContentNotice from '../components/common/AIContentNotice';
import { useEffect, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import { request, operationKey } from '../services/client';
import { useSession } from '../stores/session';
import { randomUUID } from '../utils/uuid';
import LegalFooter from '../components/common/LegalFooter';
import ProductLogo from '../components/common/ProductLogo';
import './SharedLanding.css';

type Dimension = { name: string; score: number | null; feedback?: string; evidence?: string[] };
type Snapshot = { token: string; scene: string; title: string; description?: string; nickname?: string; score?: number; question?: string; generalized?: boolean; dimensions?: Dimension[]; invite_code?: string; disclaimer: string; mock?: boolean; question_id?: string; company_id?: string; position_code?: string; growth?: { interviews: number; answers: number; streak: number; first_score?: number; latest_score?: number } };
type Practice = { id: string; status: string; rounds: { round_no: number; question: string; answer: string | null }[]; report?: { overall_score: number | null; dimensions: Dimension[]; suggestions: string[]; reference_approach: string }; report_task?: { id: string } };
function visitor() { let value = localStorage.getItem('interview-share-visitor'); if (!value) { value = randomUUID(); localStorage.setItem('interview-share-visitor', value); } return value; }

export default function SharedLanding() {
  const { token = '' } = useParams();
  const loginToken = useSession(s => s.token), navigate = useNavigate();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null), [practice, setPractice] = useState<Practice | null>(null);
  const [text, setText] = useState(''), [advice, setAdvice] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  useEffect(() => {
    let alive = true;
    request<Snapshot>('GET', '/shares/' + encodeURIComponent(token), undefined, undefined, { anonymous: true }).then(async value => {
      if (!alive) return; setSnapshot(value);
      try {
        const visit = await request<{visit_id:string}>('POST', '/shares/' + token + '/visits', { visitor_id: visitor() }, undefined, { anonymous: true });
        const raw = localStorage.getItem('interview-share-touch'), existing = raw ? JSON.parse(raw) : null;
        if (!existing || existing.expires < Date.now()) localStorage.setItem('interview-share-touch', JSON.stringify({ token, visit_id: visit.visit_id, expires: Date.now() + 7 * 86400000 }));
        if (loginToken) {
          const touch = JSON.parse(localStorage.getItem('interview-share-touch') || 'null');
          if (touch) await request('POST', '/shares/' + touch.token + '/claim', { visit_id: touch.visit_id, visitor_id: visitor() });
        }
      } catch { /* Attribution cannot prevent reading a public snapshot. */ }
    }).catch(e => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [token, loginToken]);
  useEffect(() => {
    if (practice?.status !== 'FINISHING') return;
    const timer = setTimeout(() => { request<Practice>('GET', '/share-challenges/' + practice.id).then(setPractice).catch(e => setError(e.message)); }, 1800);
    return () => clearTimeout(timer);
  }, [practice]);
  const blocked = useBlocker(({currentLocation,nextLocation}) => practice?.status === 'IN_PROGRESS' && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocked.state !== 'blocked') return;
    if (window.confirm('本题尚未完成。离开后已提交的回答会保留，是否确认离开？')) blocked.proceed(); else blocked.reset();
  }, [blocked]);
  useEffect(() => {
    if (practice?.status !== 'IN_PROGRESS') return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload',warn);
    return () => window.removeEventListener('beforeunload',warn);
  }, [practice?.status]);
  const auth = '/login?invite=' + encodeURIComponent(snapshot?.invite_code || '') + '&returnTo=' + encodeURIComponent('/shared/' + token);
  async function start() {
    if (!loginToken) { navigate(auth); return; }
    if (!snapshot || busy) return;
    setBusy(true); setError('');
    try {
      if (snapshot.scene === 'BANK') {
        const body = { question_id: snapshot.question_id, company_id: snapshot.company_id, position_code: snapshot.position_code };
        const value = await request<{id:string}>('POST', '/question-practice/sessions', body, operationKey('shared-bank-' + token));
        navigate('/question-bank/practice/' + value.id); return;
      }
      const value = await request<Practice>('POST', '/shares/' + token + '/challenges', {}, operationKey('shared-start-' + token));
      setPractice(await request<Practice>('GET', '/share-challenges/' + value.id));
    } catch (e) { setError(e instanceof Error ? e.message : '暂未完成，请稍后重试'); }
    finally { setBusy(false); }
  }
  async function answer(end = false) {
    const current = practice?.rounds.find(r => r.answer == null); if (!current || !text.trim() || busy || !practice) return;
    const body = { round_no: current.round_no, text: text.trim(), mode: 'TEXT', end_session: end };
    setBusy(true); setError('');
    try { const value = await request<Practice>('POST', '/share-challenges/' + practice.id + '/answers', body, operationKey('share-answer-' + practice.id + JSON.stringify(body)), { timeout: 90000 }); setPractice(value); setText(''); }
    catch (e) { setError(e instanceof Error ? e.message : '回答已保留，请重试'); }
    finally { setBusy(false); }
  }
  async function sendAdvice() {
    if (busy || advice.trim().length < 5) return; setBusy(true);
    try { await request('POST', '/shares/' + token + '/replies', { visitor_id: visitor(), content: advice.trim() }, undefined, { anonymous: true }); setAdvice(''); setNotice('建议已送达，仅分享人可以查看。'); }
    catch (e) { setError(e instanceof Error ? e.message : '提交失败'); }
    finally { setBusy(false); }
  }
  return <main className="shared-landing"><header><ProductLogo className="shared-logo"/><strong>天天AI面试</strong></header>{snapshot && snapshot.scene !== 'INVITE' && <AIContentNotice />}{snapshot ? <>
    <h1>{snapshot.title}</h1>{snapshot.description && <p>{snapshot.description}</p>}{snapshot.nickname && <p>{snapshot.nickname}</p>}
    {snapshot.score != null && <p className="shared-score">{snapshot.score}<small> / 100</small></p>}
    {snapshot.mock && <p className="notice">模拟 AI 体验报告，不代表真实能力评分。</p>}
    {snapshot.question && <section className="shared-card"><h2>挑战题目</h2><p>{snapshot.question}</p>{snapshot.generalized && <small>已转换为通用场景，不包含分享者的个人经历和原始回答。</small>}</section>}
    {!!snapshot.dimensions?.length && <section className="shared-card">{snapshot.dimensions.map(d => <p key={d.name}>{d.name}：{d.score ?? '信息不足'}</p>)}</section>}
    {snapshot.growth && <section className="shared-card"><h2>成长足迹</h2><p>完成 {snapshot.growth.interviews} 场面试 · 回答 {snapshot.growth.answers} 道题 · 连续练习 {snapshot.growth.streak} 天</p>{snapshot.growth.first_score != null && <p>从 {snapshot.growth.first_score} 分到 {snapshot.growth.latest_score} 分</p>}</section>}
    {!practice && <div className="shared-actions">{snapshot.question && <button className="btn primary" disabled={busy} onClick={start}>{busy ? '正在准备…' : '我来答一遍，看看AI怎么追问'}</button>}<Link className="btn secondary" to={loginToken ? '/interviews/new' : auth}>{loginToken ? '围绕目标岗位，开始模拟面试' : '注册领3次，先和AI练一场'}</Link><Link to="/billing">查看 VIP 权益</Link></div>}
    {practice && <section className="shared-card"><h2>我的作答</h2>{practice.rounds.map(r => <article key={r.round_no}><h3>第 {r.round_no} 轮 · AI 面试官</h3><p>{r.question}</p>{r.answer && <blockquote>{r.answer}</blockquote>}</article>)}
      {practice.status === 'IN_PROGRESS' && <><textarea aria-label="本题回答" maxLength={100000} value={text} onChange={e => setText(e.target.value)} placeholder="写下你的回答，AI 将继续追问，最多三轮"/><div className="shared-actions"><button className="btn primary" disabled={busy || !text.trim()} onClick={() => answer()}>提交，继续追问</button><button className="btn danger" disabled={busy || !text.trim()} onClick={() => answer(true)}>提交并结束作答</button></div></>}
      {practice.status === 'FINISHING' && <p role="status">回答已保存，正在生成六维复盘…</p>}
      {practice.status === 'REPORT_FAILED' && <button className="btn secondary" onClick={async () => { try { await request('POST', '/tasks/' + practice.report_task?.id + '/retry', {}); setPractice(await request<Practice>('GET', '/share-challenges/' + practice.id)); } catch(e) { setError(e instanceof Error ? e.message : '重试失败'); } }}>重试生成复盘</button>}
      {practice.report && <><h2>本题复盘 · {practice.report.overall_score ?? '信息不足'}</h2>{practice.report.dimensions.map(d => <article key={d.name}><h3>{d.name} · {d.score ?? '信息不足'}</h3><p>{d.feedback}</p>{d.evidence?.map(q => <blockquote key={q}>“{q}”</blockquote>)}</article>)}<h3>练习建议</h3>{practice.report.suggestions.map(s => <p key={s}>{s}</p>)}<details><summary>查阅本题参考思路</summary><p>{practice.report.reference_approach}</p></details><Link className="btn primary" to="/interviews/new">继续体验完整面试</Link></>}
    </section>}
    {snapshot.scene === 'HELP' && <section className="shared-card"><h2>给好友一点建议</h2><textarea aria-label="给好友的建议" maxLength={2000} value={advice} onChange={e => setAdvice(e.target.value)} placeholder="仅分享人可读，请勿填写个人隐私（至少5字）"/><button className="btn primary" disabled={busy || advice.trim().length < 5} onClick={sendAdvice}>提交建议（无需登录）</button></section>}
    <p className="shared-disclaimer">{snapshot.disclaimer}</p>
  </> : !error && <p role="status">正在打开分享…</p>}<ErrorState error={error} retry={() => window.location.reload()} />{notice && <p role="status">{notice}</p>}<LegalFooter/></main>;
}
