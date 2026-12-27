import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { App } from 'antd';
import { Copy, Gift, UsersRound } from 'lucide-react';
import { api } from '../services/api';
import { useSession } from '../stores/session';
import { ErrorState, Loading, PageHeading } from '../components/common/ui';
import { dateText } from '../utils/interview';
import { SystemAvatar } from '../components/common/SystemAvatar';
import { signedUrl } from '../features/media/urls';
import type { ModeCredits, UsageRecord } from '../types/domain';

const rewardModeNames: Record<string, string> = {
  TEXT: '文字面试',
  VOICE: '语音面试',
  VIDEO: '视频面试',
  UNIVERSAL: '通用面试',
};
const rewardText = (rewards: ModeCredits) =>
  Object.entries(rewards)
    .filter(([, quantity]) => quantity > 0)
    .map(([mode, quantity]) => `${rewardModeNames[mode] ?? '面试'} ${quantity} 次`)
    .join(' + ') || '暂无额外奖励';
export default function Invitations() {
  const { user, mode } = useSession();
  const { message } = App.useApp();
  const [copied, setCopied] = useState(false);
  const [copyFallback, setCopyFallback] = useState(false);
  const query = useQuery({
    queryKey: ['invitation', user?.id],
    queryFn: api.invitation,
    enabled: mode === 'live',
  });
  const data = query.data;
  const rewardRecords = data?.reward_records ?? [];
  const invitationText = data
    ? [
        '注册送3次通用面试权益｜面试怕被追问？先和AI练一场',
        '简历上的经历，面试时怎么讲清楚？围绕目标岗位和经历，练回答、接追问，答完再看复盘建议。',
        '文字、语音、视频，选你习惯的方式开始。',
        data.rules.enabled && Object.values(data.rules.inviter_rewards).some((value) => value > 0)
          ? `每成功邀请 ${data.rules.threshold} 位新朋友，邀请人可获 ${rewardText(data.rules.inviter_rewards)}。`
          : '',
        data.rules.enabled && Object.values(data.rules.invitee_rewards).some((value) => value > 0)
          ? `受邀好友完成手机号验证并注册，除3次注册通用权益外，额外享 ${rewardText(data.rules.invitee_rewards)}。`
          : '',
        `我的邀请码：${data.code}`,
        '点这里领取注册权益，开始第一场练习：',
        data.url,
        '天天AI面试 · 邀请奖励按好友注册时的活动规则发放。',
      ]
        .filter(Boolean)
        .join('\n')
    : '';
  async function copy() {
    if (!invitationText) return;
    try {
      await navigator.clipboard.writeText(invitationText);
      setCopied(true);
      setCopyFallback(false);
      void message.success('邀请文案已复制');
    } catch {
      setCopyFallback(true);
      void message.info('请选中下方文案手动复制');
    }
  }
  return (
    <div className="invitations-page">
      <PageHeading title="邀请好友" />
      {mode === 'demo' ? (
        <div className="info-banner">
          演示模式不发放邀请奖励。连接真实后端后，可查看专属邀请码与奖励规则。
        </div>
      ) : query.isPending ? (
        <Loading label="正在读取邀请信息…" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : (
        data && (
          <>
            <section className="panel invitation-hero">
              <span className="advice-icon">
                <Gift size={24} />
              </span>
              <p className="section-kicker">YOUR INVITATION CODE</p>
              <h2>{data.code}</h2>
              <p>面试怕被追问？邀请朋友先和AI练一场。</p>
              <p>注册送3次通用面试权益，邀请奖励按当前活动规则发放。</p>
              <div className="invitation-link">
                <input
                  aria-label="专属邀请链接"
                  readOnly
                  value={data.url}
                  onFocus={(event) => event.target.select()}
                />
                <button className="btn primary" onClick={() => void copy()}>
                  <Copy size={16} />
                  {copied ? '再次复制' : '复制邀请文案'}
                </button>
              </div>
              {copyFallback && (
                <textarea
                  aria-label="邀请分享文案"
                  rows={7}
                  readOnly
                  value={invitationText}
                  onFocus={(event) => event.target.select()}
                  style={{ width: '100%', marginTop: 12 }}
                />
              )}
            </section>
            <div className="invitation-stats">
              <section className="panel">
                <span>有效邀请</span>
                <strong>
                  {data.valid_invites}
                  <small> 人</small>
                </strong>
              </section>
              <section className="panel">
                <span>已获邀请奖励</span>
                <strong>
                  {data.reward_count}
                  <small> 次发放</small>
                </strong>
              </section>
              <section className="panel">
                <span>距离下一次奖励</span>
                <strong>
                  {data.rules.enabled ? data.next_reward_in : '—'}
                  <small> 人</small>
                </strong>
              </section>
            </div>
            <section className="panel invitation-rules">
              <h2>
                <Gift size={20} /> 当前奖励规则
              </h2>
              {data.rules.enabled ? (
                <>
                  {Object.values(data.rules.inviter_rewards).some((value) => value > 0) ? (
                    <p>
                      每成功邀请 <b>{data.rules.threshold}</b> 名好友，可获得{' '}
                      <b>{rewardText(data.rules.inviter_rewards)}</b>。
                    </p>
                  ) : (
                    <p>当前活动未设置邀请人额外奖励。</p>
                  )}
                  {Object.values(data.rules.invitee_rewards).some((value) => value > 0) ? (
                    <p>
                      受邀好友完成账号验证并注册，额外获得 <b>{rewardText(data.rules.invitee_rewards)}</b>。
                    </p>
                  ) : (
                    <p>好友注册送3次通用面试权益，当前未设置额外受邀奖励。</p>
                  )}
                  <p className="muted">
                    当前规则已邀请 {data.current_rule_invites}{' '}
                    人。每达到一次门槛发放一次；新规则只影响之后注册的好友，历史奖励保留。
                  </p>
                </>
              ) : (
                <p>邀请奖励暂未开启，已获得的奖励仍可使用。</p>
              )}
            </section>
            <section className="panel invitation-history">
              <h2>
                <Gift size={20} /> 已到账的邀请权益
              </h2>
              {rewardRecords.length ? (
                rewardRecords.map((record: UsageRecord) => (
                  <div className="invitation-reward-row" key={record.id}>
                    <span>{record.usage_type === 'INVITER_REWARD' ? '邀请好友奖励' : '邀请码注册奖励'}</span>
                    <small>
                      {Object.entries(record.credit_allocations)
                        .filter(([, quantity]) => Number(quantity) > 0)
                        .map(([mode, quantity]) => `${rewardModeNames[mode] ?? mode} +${quantity} 次`)
                        .join(' · ')}
                    </small>
                    <time>{dateText(record.created_at)}</time>
                    <span className="tag green">已到账</span>
                  </div>
                ))
              ) : (
                <p className="muted">暂无奖励记录</p>
              )}
            </section>
            <section className="panel invitation-history">
              <h2>
                <UsersRound size={20} /> 最近邀请记录
              </h2>
              {data.recent.length ? (
                data.recent.map((row) => (
                  <div className="invitation-friend-row" key={row.id}>
                    {row.avatar_url ? (
                      <img src={signedUrl(row.avatar_url)} alt="" />
                    ) : (
                      <SystemAvatar avatarKey={row.system_avatar_key} label={row.nickname || '受邀好友'} />
                    )}
                    <span className="invitation-friend-info">
                      <strong>{row.nickname || '新用户'}</strong>
                      <small>{row.uid ? `用户 ID：${row.uid}` : '已注册用户'}</small>
                    </span>
                    <time>{dateText(row.registered_at)}</time>
                    <span className="tag green">已注册</span>
                  </div>
                ))
              ) : (
                <p className="muted">暂无邀请记录</p>
              )}
            </section>
          </>
        )
      )}
    </div>
  );
}
