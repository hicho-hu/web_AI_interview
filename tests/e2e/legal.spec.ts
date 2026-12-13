import { test, expect } from "@playwright/test";
const company = "杭州超创慧果智能科技有限公司";
test("注册页协议可完整查阅，关闭后保留表单且不自动同意", async ({ page }) => {
  await page.route("**/api/v1/auth/methods", (r) =>
    r.fulfill({
      json: {
        code: "OK",
        message: "ok",
        request_id: "legal",
        data: {
          purposes: { REGISTER: true, LOGIN: true },
          dev_login_enabled: true,
        },
      },
    }),
  );
  await page.goto("/login?invite=FRIEND");
  await page.getByRole("button", { name: "注册账号", exact: true }).click();
  await page.getByLabel("手机号", { exact: true }).fill("13800138000");
  await page
    .getByLabel("设置新密码", { exact: true })
    .fill("Browser-password-2026");
  await expect(page.getByText("已填邀请码", { exact: true })).toBeVisible();
  await expect(page.getByLabel("昵称", { exact: true })).toBeHidden();
  await page.getByRole("button", { name: "用户协议", exact: true }).click();
  let dialog = page.getByRole("dialog", { name: "用户协议", exact: true });
  await expect(dialog).toContainText(company);
  await expect(dialog).not.toContainText(/V1\.0|更新时间|生效日期/);
  await expect(
    dialog.getByRole("link", { name: "在新窗口完整阅读" }),
  ).toHaveAttribute("href", "/terms");
  await dialog.getByRole("button", { name: "已阅读", exact: true }).click();
  await expect(page.getByRole("checkbox")).not.toBeChecked();
  await expect(page.getByLabel("手机号", { exact: true })).toHaveValue(
    "13800138000",
  );
  await expect(page.getByLabel("设置新密码", { exact: true })).toHaveValue(
    "Browser-password-2026",
  );
  await page.getByRole("button", { name: "隐私政策", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "隐私政策", exact: true });
  await expect(dialog).toContainText("短信服务处理接收手机号");
  await expect(dialog).not.toContainText(/V1\.0|更新时间|生效日期/);
});
test("三个法律页面公开可访问，含公司版权和独立导航", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const [path, title] of [
    ["/terms", "用户协议"],
    ["/privacy", "隐私政策"],
    ["/disclaimer", "免责声明与版权声明"],
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    await expect(page.locator(".legal-operator")).toContainText(company);
    await expect(page.locator("footer")).toContainText(company);
    await expect(page.locator(".legal-document")).not.toContainText(
      /V1\.0|更新时间|生效日期/,
    );
    await expect(
      page
        .locator(".legal-page-nav")
        .getByRole("link", { name: "联系运营方", exact: true }),
    ).toHaveAttribute("href", "/support");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
test("隐私诉求发送到现有本人反馈接口，可查看处理回复", async ({ page }) => {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "interview-session",
      JSON.stringify({
        state: {
          token: "support-owner",
          user: { id: "10000000", uid: "10000000", nickname: "反馈用户" },
          mode: "live",
        },
        version: 0,
      }),
    ),
  );
  let posted: any = null;
  let authorization = "";
  await page.route("**/api/v1/feedback**", async (route) => {
    if (route.request().method() === "POST") {
      posted = route.request().postDataJSON();
      authorization = route.request().headers()["authorization"];
      await route.fulfill({
        status: 201,
        json: {
          code: "OK",
          message: "ok",
          request_id: "legal",
          data: { id: "support-1", status: "OPEN" },
        },
      });
      return;
    }
    await route.fulfill({
      json: {
        code: "OK",
        message: "ok",
        request_id: "legal",
        data: {
          items: posted
            ? [
                {
                  id: "support-1",
                  ...posted,
                  status: "RESOLVED",
                  reply: "已核对并处理您的个人信息请求",
                },
              ]
            : [],
          total: posted ? 1 : 0,
          page: 1,
          page_size: 20,
        },
      },
    });
  });
  await page.goto("/support");
  await page
    .getByLabel("请求说明", { exact: true })
    .fill("希望核对并更正我的简历解析信息");
  await page.getByRole("button", { name: "提交请求", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("support-1");
  await expect(
    page.getByText("运营方回复：已核对并处理您的个人信息请求", { exact: true }),
  ).toBeVisible();
  expect(posted).toEqual({
    category: "PRIVACY",
    content: "希望核对并更正我的简历解析信息",
  });
  expect(authorization).toBe("Bearer support-owner");
});
