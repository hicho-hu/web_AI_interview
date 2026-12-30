import type { Interview } from '../../types/domain';

export function interviewLifetime(
  item: Pick<Interview, 'started_at' | 'status' | 'lifecycle_expires_at' | 'lifecycle_expired'>,
  now = Date.now(),
) {
  const timestamp = (value: string) =>
    Date.parse(
      value
        .trim()
        .replace(' ', 'T')
        .replace(/(\.\d{3})\d+/, '$1') + (/Z$|[+-]\d\d:\d\d$/.test(value) ? '' : 'Z'),
    );
  const end = item.lifecycle_expires_at
    ? timestamp(item.lifecycle_expires_at)
    : item.started_at
      ? timestamp(item.started_at) + 86400000
      : NaN;
  if (!Number.isFinite(end)) return '';
  if (item.lifecycle_expired || (end <= now && ['IN_PROGRESS', 'PAUSED'].includes(item.status)))
    return '已满24小时，面试已超时结束';
  const date = new Date(end);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `有效至 ${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())} · 暂停不延长24小时有效期`;
}
