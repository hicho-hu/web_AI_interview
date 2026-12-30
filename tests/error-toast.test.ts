import { afterEach, describe, expect, it, vi } from 'vitest';
afterEach(() => {
  vi.useRealTimers();
  vi.resetModules();
});
describe('error toast delivery', () => {
  it('delivers readable messages and collapses duplicate failures within the display window', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T00:00:00Z'));
    const { showErrorToast } = await import('../src/utils/errorToast');
    const display = vi.fn();
    showErrorToast(new Error('保存失败，请重试'), display);
    showErrorToast('保存失败，请重试', display);
    expect(display).toHaveBeenCalledTimes(1);
    expect(display).toHaveBeenCalledWith('保存失败，请重试');
    vi.advanceTimersByTime(3501);
    showErrorToast('保存失败，请重试', display);
    expect(display).toHaveBeenCalledTimes(2);
  });
  it('normalizes unknown failures without exposing objects or stack traces', async () => {
    const { errorText } = await import('../src/utils/errorToast');
    expect(errorText({})).toBe('操作未完成，请重试');
    expect(errorText(new Error('权限不足'))).toBe('权限不足');
    expect(errorText('  网络异常  ')).toBe('网络异常');
  });
});
