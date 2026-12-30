import { test, expect } from '@playwright/test';
import { defaultConfig } from '../../src/features/interviews/schema';
import type { Interview, Mode, User } from '../../src/types/domain';

for (const mode of ['TEXT', 'VOICE', 'VIDEO'] as Mode[])
  test(`${mode} 浏览器返回和页面返回都确认，暂停后显示24小时截止时间`, async ({ page }) => {
    const user: User = {
      id: '10000000',
      uid: '10000000',
      nickname: '回归用户',
      status: 'ACTIVE',
      remaining_interviews: 3,
      created_at: new Date().toISOString(),
    };
    const row: Interview = {
      id: 'lifecycle-interview',
      job_profile_id: 'job',
      job_title: '测试岗位',
      resume_asset_id: null,
      status: 'IN_PROGRESS',
      mode,
      config: { ...defaultConfig, mode },
      current_turn_no: 1,
      elapsed_seconds: 30,
      created_at: new Date().toISOString(),
      started_at: new Date().toISOString(),
      ended_at: null,
      lifecycle_expires_at: new Date(Date.now() + 86400000).toISOString(),
      lifecycle_expired: false,
      overall_score: null,
      prepare_task_id: null,
      report_task_id: null,
      failure_code: null,
      version: 1,
      current_question: {
        id: 'question',
        turn_no: 1,
        turn_type: 'MAIN',
        main_index: 0,
        parent_turn_id: null,
        competency: '项目经验',
        question: '请介绍你的项目经验。',
        transcript: null,
        status: 'WAITING_ANSWER',
        task_id: null,
        question_audio: null,
        answer_media: null,
      },
    };
    let pauses = 0;
    await page.addInitScript(
      (user) =>
        sessionStorage.setItem(
          'interview-session',
          JSON.stringify({ state: { token: 'synthetic', user, mode: 'live' }, version: 0 }),
        ),
      user,
    );
    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      let data: unknown = { items: [], total: 0 };
      if (path.endsWith('/users/me')) data = user;
      else if (path.endsWith('/pause')) {
        pauses++;
        row.status = 'PAUSED';
        data = row;
      } else if (path.endsWith('/interviews')) data = { items: [row], total: 1, page: 1, page_size: 20 };
      else if (path.endsWith('/interviews/' + row.id)) data = row;
      await route.fulfill({ json: { code: 'OK', data, message: 'ok', request_id: 'lifecycle-fixture' } });
    });
    await page.goto('/history');
    await page.locator('.interview-row').first().click();
    await expect(page.getByRole('note', { name: '面试有效期' })).toContainText('暂停不延长24小时');
    await page.evaluate(() => history.back());
    await expect(page.getByRole('dialog', {name: '离开当前面试？', exact: true})).toHaveCount(1);
    await expect(page.locator('.ant-modal-confirm-title')).toHaveText('离开当前面试？');
    await page.getByRole('button', { name: '继续面试', exact: true }).click();
    await expect(page).toHaveURL(/\/room$/);
    expect(pauses).toBe(0);
    if (mode === 'TEXT') {
      await page.locator('textarea').first().fill('这是一段尚未提交、返回后继续编辑的回答。');
    }
    await page.getByRole('link', { name: '我的面试', exact: true }).click();
    await expect(page.getByRole('dialog', {name: '离开当前面试？', exact: true})).toHaveCount(1);
    await expect(page.locator('.ant-modal-confirm-title')).toHaveText('离开当前面试？');
    await page.getByRole('button', { name: '暂停离开', exact: true }).click();
    await expect(page).toHaveURL(/\/history$/);
    expect(pauses).toBe(1);
    await expect(page.locator('.interview-row').first()).toContainText('有效至');
    if (mode === 'TEXT') {
      await page.locator('.interview-row').first().click();
      await expect(page.locator('textarea').first()).toHaveValue('这是一段尚未提交、返回后继续编辑的回答。');
    }
  });
