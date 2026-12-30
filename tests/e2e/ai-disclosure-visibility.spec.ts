import { test, expect, devices, type Page } from '@playwright/test';
import { defaultConfig } from '../../src/features/interviews/schema';
const notice = (page: Page) => page.getByRole('note', { name: 'AI生成内容提示' });
const user = {
  id: '10000000',
  uid: '10000000',
  nickname: '测试用户',
  status: 'ACTIVE',
  remaining_interviews: 3,
};
const record = {
  id: 'ai-history',
  job_title: '后端工程师',
  status: 'COMPLETED',
  mode: 'TEXT',
  created_at: '2026-12-28T01:00:00Z',
  updated_at: '2026-12-28T01:00:00Z',
  elapsed_seconds: 60,
  overall_score: 80,
  config: { ...defaultConfig },
};
async function login(page: Page) {
  await page.addInitScript(
    (user) =>
      sessionStorage.setItem(
        'interview-session',
        JSON.stringify({ state: { token: 'fixture', user, mode: 'live' }, version: 0 }),
      ),
    user,
  );
}
for (const mobile of [false, true])
  test.describe(mobile ? '手机可见性' : '桌面可见性', () => {
    if (mobile)
      test.use({
        userAgent: devices['iPhone 13'].userAgent,
        isMobile: true,
        hasTouch: true,
        viewport: { width: 375, height: 812 },
      });
    test('空记录、无匹配结果与加载失败时隐藏，有记录时显示', async ({ page }) => {
      await login(page);
      let state: 'empty' | 'rows' | 'error' = 'empty';
      await page.route('**/api/v1/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/interviews') && state === 'error') {
          await route.fulfill({
            status: 503,
            json: { code: 'UNAVAILABLE', message: '测试读取失败', request_id: 'history-error' },
          });
          return;
        }
        const data = path.endsWith('/users/me')
          ? user
          : path.endsWith('/interviews')
            ? {
                items: state === 'rows' ? [record] : [],
                total: state === 'rows' ? 1 : 0,
                page: 1,
                page_size: 20,
              }
            : { items: [], total: 0 };
        await route.fulfill({
          json: { code: 'OK', data, message: 'ok', request_id: 'ai-history-visibility' },
        });
      });
      await page.goto('/history');
      await expect(page.getByRole('heading', { name: '模拟面试记录', exact: true })).toBeVisible();
      await expect(notice(page)).toHaveCount(0);
      await expect(page.getByText('暂无面试记录', { exact: true })).toBeVisible();
      state = 'rows';
      await page.reload();
      await expect(page.getByText('后端工程师', { exact: true }).first()).toBeVisible();
      await expect(notice(page)).toBeVisible();
      await page.getByRole('textbox', { name: /搜索/ }).fill('不存在的岗位');
      await expect(page.getByText('暂时没有符合条件的记录', { exact: true })).toBeVisible();
      await expect(notice(page)).toHaveCount(0);
      state = 'error';
      await page.reload();
      await expect(page.getByText('测试读取失败', { exact: true })).toBeVisible();
      await expect(page.locator('.ant-message-error')).toContainText('测试读取失败');
      await expect(page.getByRole('button', { name: '重试', exact: true })).toBeVisible();
      await expect(notice(page)).toHaveCount(0);
      await page.screenshot({
        path: `test-results/ai-notice-empty-${mobile ? 'phone' : 'desktop'}.png`,
        fullPage: true,
      });
    });
  });
test('登录表单、空白面试配置和分享失效页不显示生成内容标识', async ({ page }) => {
  await page.goto('/login');
  await expect(notice(page)).toHaveCount(0);
  await expect(page.locator('.legal-ai-disclosure')).toHaveCount(0);
  await login(page);
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.includes('/shares/')) {
      await route.fulfill({
        status: 404,
        json: { code: 'RESOURCE_NOT_FOUND', message: '分享链接已失效', request_id: 'invalid-share' },
      });
      return;
    }
    const data = path.endsWith('/users/me') ? user : { items: [], total: 0 };
    await route.fulfill({ json: { code: 'OK', data, message: 'ok', request_id: 'ai-empty-setup' } });
  });
  await page.goto('/interviews/new');
  await expect(page.getByRole('heading', { name: '新建面试', exact: true })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  const jobTitle = page.locator('#job-title');
  await jobTitle.fill('');
  expect(await jobTitle.evaluate((element: HTMLInputElement) => element.checkValidity())).toBe(false);
  await expect(page.locator('.ant-message-error')).toContainText('请完整填写必填信息');
  await expect(jobTitle).toBeFocused();
  await page.goto('/shared/missing-ai-share-token');
  await expect(page.getByText('分享链接已失效', { exact: true })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});
