import { expect, it } from 'vitest';
import { interviewLifetime } from '../src/features/interviews/lifecycle';

it('暂停计入24小时，已完成记录不因日后查阅而误标超时', () => {
  const row = { started_at: '2026-12-27 12:00:00.123456+00:00', status: 'PAUSED' as const };
  expect(interviewLifetime(row, Date.parse('2026-12-28T11:59:00Z'))).toContain('暂停不延长24小时');
  expect(interviewLifetime(row, Date.parse('2026-12-28T12:01:00Z'))).toBe('已满24小时，面试已超时结束');
  expect(
    interviewLifetime({ ...row, status: 'COMPLETED' }, Date.parse('2026-12-29T00:00:00Z')),
  ).not.toContain('已超时');
  expect(interviewLifetime({ ...row, started_at: null })).toBe('');
});
