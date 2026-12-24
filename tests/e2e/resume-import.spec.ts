import { test, expect, type Page } from '@playwright/test';
import type { User } from '../../src/types/domain';
const user: User = {
  id: '10000042',
  uid: '10000042',
  nickname: '合成上传账号',
  status: 'ACTIVE',
  remaining_interviews: 3,
  created_at: '2026-12-24T00:00:00Z',
};
async function fixture(page: Page, loggedIn = true) {
  let saved = false;
  const uploads: unknown[] = [];
  const accesses: string[] = [];
  if (loggedIn)
    await page.addInitScript(
      (user) =>
        sessionStorage.setItem(
          'interview-session',
          JSON.stringify({ state: { token: 'synthetic-resume-token', user, mode: 'live' }, version: 0 }),
        ),
      user,
    );
  const resume = {
    id: 'synthetic-resume',
    asset_id: 'synthetic-asset',
    filename: 'synthetic-resume.pdf',
    size_bytes: 32,
    parse_status: 'READY',
    available: true,
    created_at: user.created_at,
  };
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    accesses.push(path);
    let data: unknown = {};
    if (path.endsWith('/auth/methods'))
      data = { purposes: { LOGIN: true, REGISTER: true, RESET_PASSWORD: true } };
    else if (path.endsWith('/users/me/consents')) data = { policy_version: '1.0', items: [] };
    else if (path.endsWith('/resumes/upload-url')) {
      uploads.push(route.request().postDataJSON());
      expect(route.request().headers().authorization).toBe('Bearer synthetic-resume-token');
      data = {
        asset_id: resume.asset_id,
        resume_id: resume.id,
        upload_url: '/__synthetic_resume_put',
        method: 'PUT',
        headers: { 'Content-Type': 'application/pdf' },
      };
    } else if (path.endsWith('/media/synthetic-asset/complete')) {
      saved = true;
    } else if (path.endsWith('/resumes/synthetic-resume')) data = resume;
    else if (path.endsWith('/resumes'))
      data = { items: saved ? [resume] : [], total: saved ? 1 : 0, page: 1, page_size: 100 };
    await route.fulfill({ json: { code: 'OK', message: 'ok', request_id: 'synthetic-resume', data } });
  });
  await page.route('**/__synthetic_resume_put', (route) => route.fulfill({ status: 200, body: '' }));
  return { uploads, accesses };
}
test('local resume page requires phone login and does not expose a file picker before authentication', async ({
  page,
}) => {
  const data = await fixture(page, false);
  await page.goto('/resume-upload?expected_uid=10000042');
  await expect(page.getByRole('heading', { name: '验证手机号' })).toBeVisible();
  await expect(page.getByRole('button', { name: '注册账号', exact: true })).toHaveCount(0);
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  expect(data.accesses.filter((path) => path.includes('/resumes'))).toEqual([]);
});
test('a different web account cannot upload into the mini program resume library', async ({ page }) => {
  const data = await fixture(page);
  await page.goto('/resume-upload?expected_uid=10000043');
  await expect(page.getByRole('alert')).toContainText('当前网页账号与小程序账号不同');
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  expect(data.accesses.filter((path) => path.includes('/resumes'))).toEqual([]);
  await page.getByRole('button', { name: '切换手机号登录' }).click();
  await expect(page.getByRole('heading', { name: '验证手机号' })).toBeVisible();
});
test('local file picker uploads and saves a synthetic resume to the matching account on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const data = await fixture(page);
  await page.goto('/resume-upload?expected_uid=10000042');
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '上传新简历', exact: true }).click();
  await (
    await picker
  ).setFiles({
    name: 'synthetic-resume.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\nsynthetic resume\n%%EOF'),
  });
  await expect(page.locator('.resume-import-success')).toContainText('简历已保存');
  await expect(page.locator('.resume-import-success')).toContainText('synthetic-resume.pdf');
  await expect(page.locator('.resume-library-record')).toHaveCount(1);
  expect(data.uploads).toHaveLength(1);
  expect(data.uploads[0]).toMatchObject({
    filename: 'synthetic-resume.pdf',
    media_type: 'RESUME',
    content_type: 'application/pdf',
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
