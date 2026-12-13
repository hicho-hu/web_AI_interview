import { test, expect } from "@playwright/test";
const ok = (data: any) => ({
  code: "OK",
  message: "ok",
  request_id: "feedback-browser",
  data,
});
test("未登录可匿名提交，网络重试使用同一幂等键且页面参数不外传", async ({
  page,
}) => {
  const calls: { key?: string; authorization?: string; body: any }[] = [];
  await page.route("**/api/v1/auth/methods", (r) =>
    r.fulfill({
      json: ok({
        purposes: { REGISTER: true, LOGIN: true },
        dev_login_enabled: true,
      }),
    }),
  );
  await page.route("**/api/v1/feedback", async (route) => {
    calls.push({
      key: route.request().headers()["idempotency-key"],
      authorization: route.request().headers()["authorization"],
      body: route.request().postDataJSON(),
    });
    if (calls.length === 1) {
      await route.abort("failed");
      return;
    }
    await route.fulfill({
      status: 201,
      json: ok({ id: "anonymous-feedback-1", status: "OPEN" }),
    });
  });
  await page.goto("/login?private=do-not-copy");
  await page.getByRole("button", { name: "问题反馈", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "问题反馈", exact: true });
  await expect(modal).toContainText("匿名方式提交");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    modal.getByRole("button", { name: "提交反馈", exact: true }),
  ).toBeInViewport();
  await expect(
    modal.getByRole("tab", { name: "我的反馈", exact: true }),
  ).toHaveCount(0);
  await modal.getByRole("radio", { name: "账号与登录", exact: true }).check();
  await modal
    .getByLabel("反馈内容", { exact: true })
    .fill("注册验证码没有收到，建议展示送达失败原因");
  await modal.getByRole("button", { name: "提交反馈", exact: true }).click();
  await expect(modal.getByRole("alert")).toBeVisible();
  await modal.getByRole("button", { name: "提交反馈", exact: true }).click();
  await expect(modal.getByRole("status")).toContainText("anonymous-feedback-1");
  expect(calls).toHaveLength(2);
  expect(calls[0].key).toBeTruthy();
  expect(calls[0].key).toBe(calls[1].key);
  expect(calls[1].authorization || "").toBe("");
  expect(calls[1].body).toEqual({
    category: "ACCOUNT",
    content: "注册验证码没有收到，建议展示送达失败原因",
    page_path: "/login",
  });
});
test("登录反馈使用真实会话提交，用户可查看处理结果及回复", async ({ page }) => {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "interview-session",
      JSON.stringify({
        state: {
          token: "feedback-live-user",
          mode: "live",
          user: { id: "10000000", uid: "10000000", nickname: "反馈用户" },
        },
        version: 0,
      }),
    ),
  );
  let sent: any;
  let authorization = "";
  await page.route("**/api/v1/feedback**", async (route) => {
    if (route.request().method() === "POST") {
      sent = route.request().postDataJSON();
      authorization = route.request().headers()["authorization"];
      await route.fulfill({
        status: 201,
        json: ok({ id: "signed-feedback-1", status: "OPEN" }),
      });
      return;
    }
    await route.fulfill({
      json: ok({
        items: sent
          ? [
              {
                id: "signed-feedback-1",
                ...sent,
                status: "RESOLVED",
                status_label: "处理完成",
                reply: "问题已修复，感谢反馈",
                created_at: new Date().toISOString(),
              },
            ]
          : [],
        total: sent ? 1 : 0,
        page: 1,
        page_size: 20,
      }),
    });
  });
  await page.goto("/terms");
  await page.getByRole("button", { name: "问题反馈", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "问题反馈", exact: true });
  await expect(modal).toContainText("以账号 10000000 提交");
  await modal.getByRole("radio", { name: "复盘报告", exact: true }).check();
  await modal
    .getByLabel("反馈内容", { exact: true })
    .fill("希望报告评分说明更加详细");
  await modal.getByRole("button", { name: "提交反馈", exact: true }).click();
  await modal
    .getByRole("button", { name: "查看我的反馈", exact: true })
    .click();
  await expect(modal).toContainText("处理完成");
  await expect(modal).toContainText("问题已修复，感谢反馈");
  expect(authorization).toBe("Bearer feedback-live-user");
  expect(sent.user_id).toBeUndefined();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("演示账号主动反馈按匿名发送，不发送演示令牌", async ({ page }) => {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "interview-session",
      JSON.stringify({
        state: {
          token: "local-demo",
          mode: "demo",
          user: { id: "demo-user", uid: "10000000" },
        },
        version: 0,
      }),
    ),
  );
  let authorization: string | undefined;
  await page.route("**/api/v1/feedback", async (route) => {
    authorization = route.request().headers()["authorization"];
    await route.fulfill({
      status: 201,
      json: ok({ id: "demo-anonymous-feedback", status: "OPEN" }),
    });
  });
  await page.goto("/privacy");
  await page.getByRole("button", { name: "问题反馈", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "问题反馈", exact: true });
  await modal
    .getByLabel("反馈内容", { exact: true })
    .fill("演示页面的体验建议");
  await modal.getByRole("button", { name: "提交反馈", exact: true }).click();
  await expect(modal.getByRole("status")).toContainText(
    "demo-anonymous-feedback",
  );
  expect(authorization || "").toBe("");
});
