import { test, expect, type Page } from "@playwright/test";

const legacyUser = {
  id: "legacy-profile",
  uid: "10000000",
  nickname: "历史账号",
  status: "ACTIVE",
  created_at: "2026-01-01T00:00:00Z",
  remaining_interviews: 3,
  contact_phone: null,
  system_avatar_key: "avatar-01",
  membership: { level: "FREE", active: false, expires_at: null },
  // A stale browser session or older API response must not restore removed controls.
  email: "historical@example.test",
  has_password: true,
};

async function fixture(page: Page) {
  let user = { ...legacyUser };
  await page.addInitScript(
    (user) =>
      sessionStorage.setItem(
        "interview-session",
        JSON.stringify({
          state: { token: "account-fixture", user, mode: "live" },
          version: 0,
        }),
      ),
    user,
  );
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let value: unknown = { items: [], total: 0, page: 1, page_size: 20 };
    if (path.endsWith("/users/me")) value = user;
    if (path.endsWith("/users/me/avatar")) {
      user = { ...user, ...route.request().postDataJSON() };
      value = user;
    }
    if (path.endsWith("/users/me/contact")) {
      user = { ...user, contact_phone: route.request().postDataJSON().phone };
      value = user;
    }
    if (path.endsWith("/users/me/consents"))
      value = { policy_version: "1.0", items: [] };
    if (path.endsWith("/billing/products"))
      value = { items: [], payment_enabled: false };
    if (path.endsWith("/invitations/me"))
      value = {
        code: "FRIEND",
        url: "https://example.test/login?invite=FRIEND",
        valid_invites: 1,
        current_rule_invites: 1,
        reward_count: 0,
        next_reward_in: 1,
        rules: {
          enabled: true,
          threshold: 2,
          inviter_rewards: { TEXT: 1, VOICE: 0, VIDEO: 0 },
          invitee_rewards: { TEXT: 1, VOICE: 0, VIDEO: 0 },
        },
        recent: [
          {
            id: "friend-1",
            uid: "10000001",
            nickname: "受邀好友",
            email: "friend@example.test",
            registered_at: user.created_at,
          },
        ],
        reward_records: [],
      };
    await route.fulfill({
      json: {
        code: "OK",
        message: "ok",
        request_id: "account-fixture",
        data: value,
      },
    });
  });
}

test("旧注册链接转到当前入口并保留邀请和推广参数", async ({ page }) => {
  await page.goto("/register?invite=FRIEND&promotion=PROMO");
  await expect(page).toHaveURL(/\/login\?invite=FRIEND&promotion=PROMO$/);
  await page.getByRole("tab", { name:"体验账号", exact:true }).click();
  await expect(
    page.getByRole("heading", { name: "体验账号", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator("input[type=email], input[type=password]"),
  ).toHaveCount(0);
});

test("历史账号个人中心移除邮箱和密码操作，头像与手机号仍可修改", async ({
  page,
}) => {
  await fixture(page);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/profile");
  await expect(
    page.getByRole("heading", { name: "账号资料", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".account-settings")).not.toContainText("邮箱");
  await expect(page.locator(".profile-identity")).not.toContainText("邮箱账号");
  await expect(
    page.getByText("historical@example.test", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.locator("input[type=email], input[type=password]"),
  ).toHaveCount(0);
  await page
    .locator(".account-setting-disclosure summary")
    .filter({ hasText: "个人头像" })
    .click();
  await page.getByRole("button", { name: "选择系统头像", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "选择系统头像" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /眼镜男生/ }).click();
  await expect(page.getByText("系统头像已更新", { exact: true })).toBeVisible();
  await page
    .locator(".account-setting-disclosure summary")
    .filter({ hasText: "联系手机号" })
    .click();
  await page.getByLabel("联系手机号", { exact: true }).fill("13800138000");
  await page.getByRole("button", { name: "保存联系信息", exact: true }).click();
  await expect(
    page.getByText("联系手机号已保存", { exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("邀请记录显示用户编号，不再展示邮箱和验证邮箱说明", async ({ page }) => {
  await fixture(page);
  await page.goto("/invitations");
  await expect(page.locator(".invitation-friend-row")).toContainText(
    "用户 ID：10000001",
  );
  await expect(page.locator("#main-content")).not.toContainText("邮箱");
  await expect(page.getByLabel("专属邀请链接")).toHaveValue(/\/login\?invite=/);
});
