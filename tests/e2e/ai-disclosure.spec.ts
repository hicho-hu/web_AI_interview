import { test, expect, devices, type Page } from '@playwright/test';
const label = '本服务内容由AI生成';
async function demo(page: Page) {
  const user={id:'10000000',uid:'10000000',nickname:'测试用户',remaining_interviews:3,status:'ACTIVE'};
  await page.addInitScript(user=>sessionStorage.setItem('interview-session',JSON.stringify({state:{token:'fixture',user,mode:'live'},version:0})),user);
  await page.route('**/api/v1/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    const record={id:'sample-report',job_title:'后端工程师',status:'COMPLETED',mode:'TEXT',elapsed_seconds:60,overall_score:80,created_at:'2026-12-28T01:00:00Z',config:{duration_minutes:15,question_count:8,language:'zh-CN'}};
    const data=path.endsWith('/users/me')?user:path.endsWith('/interviews')?{items:[record],total:1,page:1,page_size:20}:{items:[],total:0};
    await route.fulfill({json:{code:'OK',data,message:'ok',request_id:'populated-ai-notice'}});
  });
}
for (const mobile of [false, true])
  test.describe(mobile ? '手机AI标识' : '桌面AI标识', () => {
    if (mobile)
      test.use({
        userAgent: devices['iPhone 13'].userAgent,
        isMobile: true,
        hasTouch: true,
        viewport: { width: 375, height: 812 },
      });
    test('使用入口的显著标识在首屏可见，且不遮挡内容', async ({ page }) => {
      await demo(page);
      for (const path of ['/dashboard', '/history']) {
        await page.goto(path);
        const notice = page.getByRole('note', {name:'AI生成内容提示'}).first();
        await expect(notice).toContainText(label);
        await expect(notice).toBeInViewport();
        const size = await notice.boundingBox();
        expect(size?.width).toBeGreaterThan(100);
        expect(
          await notice.locator('strong').evaluate((e) => parseFloat(getComputedStyle(e).fontSize)),
        ).toBeGreaterThanOrEqual(14);
      }
      await page.screenshot({
        path: `test-results/ai-disclosure-${mobile ? 'phone' : 'desktop'}.png`,
        fullPage: true,
      });
    });
  });
test('公开分享和法律正文包含AI声明，免登录可查看', async ({ page }) => {
  await page.route('**/api/v1/shares/**', async (route) => {
    const data = route.request().url().endsWith('/visits')
      ? { visit_id: 'visit' }
      : {
          token: 'public-ai-disclosure-token',
          scene: 'CHALLENGE',
          title: '注册送3次通用面试权益｜这道题你会怎么答？',
          question: '如何验证接口的兼容性？',
          disclaimer: label + '。训练评分仅供参考。',
        };
    await route.fulfill({ json: { code: 'OK', data, request_id: 'ai-disclosure-public', message: 'ok' } });
  });
  await page.goto('/shared/public-ai-disclosure-token');
  await expect(page.getByRole('note', { name: 'AI生成内容提示' })).toContainText(label);
  await expect(page.getByRole('note', { name: 'AI生成内容提示' })).toBeInViewport();
  for (const path of ['/terms', '/privacy', '/disclaimer']) {
    await page.goto(path);
    await expect(page.locator('.legal-document')).toContainText(label);
  }
});
test('讲解弹框和报告保留显著AI提示', async ({ page }) => {
  const user = {
    id: '10000000',
    uid: '10000000',
    nickname: '测试用户',
    remaining_interviews: 3,
    status: 'ACTIVE',
  };
  await page.addInitScript((user) => {
    sessionStorage.setItem(
      'interview-session',
      JSON.stringify({ state: { token: 'fixture', user, mode: 'live' }, version: 0 }),
    );
    sessionStorage.setItem('experience-feedback:10000000:PRACTICE:ai-practice', 'dismissed');
  }, user);
  const row = {
    id: 'ai-practice',
    status: 'COMPLETED',
    max_rounds: 3,
    company: { name: '示例公司' },
    question: { question_text: '如何验证接口兼容性？' },
    rounds: [
      { round_no: 1, question: '如何验证接口兼容性？', answer: '这是我的原始回答。' },
      { round_no: 2, question: '如何覆盖异常情况？', answer: '这是我的补充回答。' },
    ],
    report: {
      overall_score: 75,
      dimensions: [],
      strengths: [],
      weaknesses: [],
      suggestions: [],
      reference_approach: '请结合测试证据分析。',
      disclaimer: label + '。仅供参考。',
    },
  };
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith('/users/me')
      ? user
      : path.endsWith('/explanation')
        ? {
            status: 'READY',
            explanation: {
              overview: '参考思路',
              items: [
                {
                  round_no: 1,
                  question: row.question.question_text,
                  answer: '基于契约测试与回归测试进行验证。',
                  key_points: [],
                  common_mistakes: [],
                },
              ],
              disclaimer: label + '。不是企业官方标准答案。',
            },
          }
        : path.includes('/question-practice/sessions/')
          ? row
          : { feedback: null, dimensions: {}, items: [] };
    await route.fulfill({ json: { code: 'OK', data, request_id: 'ai-explanation', message: 'ok' } });
  });
  await page.goto('/question-bank/practice/ai-practice');
  await expect(page.locator('.question-practice-page > .ai-content-notice')).toContainText(label);
  await page.getByRole('button', { name: '查阅本题讲解', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '本题讲解 · AI 参考作答' });
  await expect(dialog.getByRole('note', { name: 'AI生成内容提示' })).toContainText(label);
  await expect(dialog.getByRole('note', { name: 'AI生成内容提示' })).toBeInViewport();
  await expect(dialog).toContainText('基于契约测试');
  await dialog.locator('.ant-modal-close').click();
  await page.locator('details:has(.practice-chat) > summary').click();
  await expect(page.locator('.practice-chat-message.is-user').first()).toContainText('这是我的原始回答。');
  await expect(page.locator('.practice-chat-message.is-user .ai-source-tag')).toHaveCount(0);
  await expect(
    page.locator('.practice-chat-message.is-interviewer').first().locator('.ai-source-tag'),
  ).toHaveCount(0);
  await expect(
    page.locator('.practice-chat-message.is-interviewer').nth(1).locator('.ai-source-tag'),
  ).toHaveText('AI生成');
});
