import { test, expect } from '@playwright/test';
for (const bound of [false, true])
  test(`Web 个人中心只读展示微信${bound ? '已绑定' : '未绑定'}状态`, async ({ page }) => {
    const user = {
      id: '10000000',
      uid: '10000000',
      nickname: '绑定状态测试',
      status: 'ACTIVE',
      remaining_interviews: 3,
      created_at: '2026-12-27T00:00:00Z',
      phone_verified: true,
      login_phone: '13800138000',
      has_phone_password: true,
      wechat_binding: { bound, display_name: bound ? '已绑定微信账号' : '未绑定微信账号' },
      membership: { level: 'FREE', active: false, expires_at: null },
    };
    await page.addInitScript(
      (user) =>
        sessionStorage.setItem(
          'interview-session',
          JSON.stringify({ state: { token: 'fixture', user, mode: 'live' }, version: 0 }),
        ),
      user,
    );
    const writes: string[] = [];
    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() !== 'GET') writes.push(path);
      const data = path.endsWith('/users/me')
        ? user
        : path.endsWith('/health/ready')
          ? { status: 'ready' }
          : { items: [], total: 0, page: 1, page_size: 20, policy_version: '1.0' };
      await route.fulfill({ json: { code: 'OK', message: 'ok', data, request_id: 'binding-display-test' } });
    });
    await page.goto('/profile');
    const card = page.locator('.wechat-binding-status');
    await expect(card).toContainText(bound ? '已绑定微信账号' : '尚未绑定微信账号');
    await expect(card.getByRole('button')).toHaveCount(0);
    expect(writes.some((p) => p.endsWith('/wechat-binding'))).toBe(false);
    if (!bound) await expect(card).toContainText('小程序');
  });
