import { test, expect } from '@playwright/test';

test('开屏宣传视频可加载与播放，手机端完整显示', async ({ page, request }) => {
  const media = await request.get('/media/ai-interview-intro-v5.mp4', { headers: { Range: 'bytes=0-1023' } });
  expect(media.status()).toBe(206);
  expect(media.headers()['content-type']).toContain('video/mp4');
  await page.goto('/login');
  await page.getByRole('tab', { name: '体验账号', exact: true }).click();
  const video = page.getByLabel('天天AI面试介绍视频', { exact: true });
  await expect(video).toBeVisible();
  const box = await video.boundingBox();
  expect(box!.y).toBeLessThan(220);
  await expect
    .poll(() => video.evaluate((node) => (node as HTMLVideoElement).readyState))
    .toBeGreaterThanOrEqual(1);
  expect(await video.evaluate((node) => (node as HTMLVideoElement).duration)).toBeCloseTo(37, 0);
  await video.click();
  await video.evaluate((node) => (node as HTMLVideoElement).play());
  await expect
    .poll(() => video.evaluate((node) => (node as HTMLVideoElement).currentTime))
    .toBeGreaterThan(0);
  await video.evaluate((node) => (node as HTMLVideoElement).pause());
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(video).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('开屏只显示体验账号，邮箱登录和注册入口已移除', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('tab', { name: '体验账号', exact: true }).click();
  await expect(page.getByRole('heading', { name: '体验账号', exact: true })).toBeVisible();
  await expect(page.getByLabel('体验账号标识')).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(1);
  await expect(page.locator('input[type="email"], input[type="password"]')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: /邮箱登录|注册账号/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '忘记密码' })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.getByLabel('天天AI面试介绍视频').boundingBox())!.y).toBeLessThan(180);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
