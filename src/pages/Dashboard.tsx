import AIContentNotice from '../components/common/AIContentNotice';
import ChartBoundary from "../components/charts/ChartBoundary";
import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownToLine,
  ArrowRight,
  AudioLines,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  FileText,
  MessageSquare,
  Mic,
  Plus,
  Sparkles,
  TrendingUp,
  Trophy,
  Video,
} from 'lucide-react';
import { api } from '../services/api';
import { useSession } from '../stores/session';
import { Empty, ErrorState, InterviewRows, Loading, PageHeading } from '../components/common/ui';
const TrendChart = lazy(() => import('../components/charts/Charts').then((m) => ({ default: m.TrendChart })));

export default function Dashboard() {
  const user = useSession((s) => s.user);
  const history = useQuery({ queryKey: ['history-all'], queryFn: api.allHistory });
  const items = history.data || [];
  const finished = items.filter((i) => i.status === 'COMPLETED');
  const scores = finished.filter((i) => i.overall_score !== null);
  const average = scores.length
    ? Math.round(scores.reduce((sum, i) => sum + i.overall_score!, 0) / scores.length)
    : null;
  const minutes = Math.round(items.reduce((sum, i) => sum + i.elapsed_seconds, 0) / 60);
  const stats = [
    {
      label: '累计模拟面试',
      value: items.length,
      unit: '场',
      icon: MessageSquare,
      color: 'blue',
    },
    {
      label: '平均综合评分',
      value: average ?? '—',
      unit: '分',
      icon: Trophy,
      color: 'orange',
    },
    {
      label: '累计练习时长',
      value: minutes,
      unit: '分钟',
      icon: Clock3,
      color: 'purple',
    },
    {
      label: '已完成的面试',
      value: finished.length,
      unit: '场',
      icon: TrendingUp,
      color: 'green',
    },
  ];
  return (
    <div className="dashboard">
      {items.length > 0 && <AIContentNotice />}
      <PageHeading
        title={`${user?.nickname || '你好'}，开始练习吧`}
      >
        <span className="today">
          <CalendarDays size={16} />
          {new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}
        </span>
      </PageHeading>
      <section className="hero-card">
        <div className="hero-copy">
          <span className="hero-tag">
            <span />
            AI 面试陪练
          </span>
          <h2>
            下一次面试，
            <br />
            多一点底气。
          </h2>
          <p>
            围绕目标岗位提问，练习后获得复盘建议。
          </p>
          <Link className="btn primary hero-button" to="/interviews/new">
            <Plus size={18} />
            开始模拟面试
            <ArrowRight size={17} />
          </Link>
          <div className="hero-benefits">
            <span>
              <Check size={13} />
              岗位定制
            </span>
            <span>
              <Check size={13} />
              动态追问
            </span>
            <span>
              <Check size={13} />
              多维度复盘
            </span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-grid" />
          <div className="art-orbit orbit-a" />
          <div className="art-orbit orbit-b" />
          <div className="art-spark spark-a">✦</div>
          <div className="art-spark spark-b">✧</div>
          <div className="art-chat art-chat-one">
            <span className="art-mini-icon">
              <Sparkles size={15} />
            </span>
            <div>
              <b>天天AI面试</b>
              <span>聊聊你最有成就感的项目？</span>
            </div>
            <i />
          </div>
          <div className="art-core">
            <div className="art-core-inner">
              <AudioLines size={60} strokeWidth={1.5} />
            </div>
          </div>
          <div className="art-chat art-chat-two">
            <span className="art-check">
              <Check size={17} />
            </span>
            <div>
              <b>回答已记录</b>
              <div className="art-wave">
                {[6, 13, 9, 20, 14, 25, 18, 12, 22, 16, 8, 14, 10, 5].map((h, i) => (
                  <i key={i} style={{ height: h }} />
                ))}
              </div>
            </div>
          </div>
          <div className="art-dot dot-one" />
          <div className="art-dot dot-two" />
        </div>
      </section>
      <section className="stats-grid" aria-label="练习统计">
        {stats.map(({ label, value, unit, icon: Icon, color }) => (
          <div className="stat-card" key={label}>
            <div className="stat-top">
              <span>{label}</span>
              <span className={`stat-icon ${color}`}>
                <Icon size={18} />
              </span>
            </div>
            <div className="stat-value">
              {history.isPending ? '—' : value}
              <small>{unit}</small>
            </div>
          </div>
        ))}
      </section>
      <div className="dashboard-columns">
        <section className="panel recent-panel">
          <div className="panel-heading">
            <div>
              <h2>最近的面试</h2>
            </div>
            <Link className="text-link" to="/history">
              查看全部
              <ArrowRight size={15} />
            </Link>
          </div>
          {history.isPending ? (
            <Loading />
          ) : history.isError ? (
            <ErrorState error={history.error} retry={() => void history.refetch()} />
          ) : items.length ? (
            <InterviewRows items={items.slice(0, 4)} />
          ) : (
            <Empty />
          )}
        </section>
        <details className="panel tips-panel copy-details">
          <summary>答题技巧</summary>
          <div className="tip-body">
            <h3>
              用 STAR 组织回答
            </h3>

            <div className="star-steps">
              {[
                ['S', '背景'],
                ['T', '任务'],
                ['A', '行动'],
                ['R', '结果'],
              ].map(([letter, word]) => (
                <div key={letter}>
                  <b>{letter}</b>
                  <small>{word}</small>
                </div>
              ))}
            </div>
          </div>
          <Link to="/interviews/new" className="tips-link">
            开始练习
            <ArrowRight size={15} />
          </Link>
        </details>
      </div>
      <div className="dashboard-lower">
        <section className="panel growth-panel">
          <div className="panel-heading">
            <div>
              <h2>评分趋势</h2>
            </div>
            <span className="chart-legend">
              <i />
              综合评分
            </span>
          </div>
          <ChartBoundary><Suspense fallback={<Loading />}>
            <TrendChart items={items} />
          </Suspense></ChartBoundary>
        </section>
        <details className="panel steps-panel copy-details">
          <summary>使用指南</summary>
          {[
            { icon: FileText, title: '选择岗位', text: '填写 JD，可选关联简历' },
            { icon: Mic, title: '完成面试', text: '选择文字、语音或视频作答' },
            { icon: ArrowDownToLine, title: '查看复盘', text: '了解优势与改进建议' },
          ].map(({ icon: Icon, title, text }, i) => (
            <div className="guide-step" key={title}>
              <span>
                <Icon size={18} />
              </span>
              <div>
                <strong>
                  <small>0{i + 1}</small>
                  {title}
                </strong>
                <p>{text}</p>
              </div>
              {i < 2 && <ChevronRight size={15} />}
            </div>
          ))}
          <div className="supported-modes">
            <span>
              <MessageSquare size={13} />
              文字
            </span>
            <span>
              <Mic size={13} />
              语音
            </span>
            <span>
              <Video size={13} />
              视频
            </span>
          </div>
        </details>
      </div>
    </div>
  );
}
