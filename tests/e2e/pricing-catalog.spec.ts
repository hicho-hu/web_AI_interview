import { test, expect, type Page } from "@playwright/test";
import { demoCatalog } from "../../src/features/billing/demoCatalog";

async function openPricing(page: Page, returning = false) {
  const user = {
    id: "10000000",
    uid: "10000000",
    storage_owner_key: "10000000",
    nickname: "套餐验收",
    status: "ACTIVE",
    remaining_interviews: 0,
    universal_interviews: 0,
    interview_credits: { TEXT: 0, VOICE: 0, VIDEO: 0 },
    created_at: new Date().toISOString(),
    membership: { level: "FREE", active: false, expires_at: null },
  };
  await page.addInitScript(
    (user) =>
      sessionStorage.setItem(
        "interview-session",
        JSON.stringify({
          state: { token: "pricing-fixture", user, mode: "live" },
          version: 0,
        }),
      ),
    user,
  );
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = { items: [], total: 0, page: 1, page_size: 20 };
    if (path.endsWith("/users/me")) data = user;
    if (path.endsWith("/billing/products"))
      data = {
        ...demoCatalog,
        mock_payment_enabled: true,
        items: demoCatalog.items.map((p) => ({
          ...p,
          can_purchase: !(returning && p.new_user_only),
          purchase_restriction:
            returning && p.new_user_only
              ? "新手礼包仅限从未成功支付的用户购买，退款后不恢复资格"
              : null,
        })),
      };
    if (path.endsWith("/billing/entitlements"))
      data = {
        ...user,
        reserved_interviews: 0,
        reserved_by_mode: { TEXT: 0, VOICE: 0, VIDEO: 0 },
      };
    await route.fulfill({
      json: { code: "OK", message: "ok", data, request_id: "pricing-fixture" },
    });
  });
  await page.goto("/billing");
  await expect(
    page.getByRole("tab", { name: "求职训练包", exact: true }),
  ).toBeVisible();
}

test("组合训练集中展示，纯VIP和单次补充可切换且移动端不横向溢出", async ({
  page,
}) => {
  await openPricing(page);
  await expect(page.locator(".billing-product")).toHaveCount(4);
  const trial = page
    .locator(".billing-product")
    .filter({ hasText: "新手体验包" });
  await expect(trial).toContainText("9.90");
  await expect(trial).toContainText("VIP 1 天");
  await expect(trial).toContainText("文字 1 次 + 语音 1 次 + 视频 1 次");
  const recommended = page.locator(".billing-product.featured");
  await expect(recommended).toContainText("30天求职冲刺包");
  await expect(recommended).toContainText("59.90");
  await expect(recommended).toContainText("VIP 30 天");
  await expect(recommended).toContainText("文字 4 次 + 语音 4 次 + 视频 2 次");
  await page.screenshot({
    path: "test-results/pricing-training.png",
    fullPage: true,
  });
  await page.getByRole("tab", { name: "真题VIP", exact: true }).click();
  await expect(page.locator(".billing-product")).toHaveCount(1);
  await expect(page.locator(".billing-product")).toContainText("真题VIP月卡");
  await expect(page.locator(".billing-product")).toContainText("29.90");
  await page.getByRole("tab", { name: "按次补充", exact: true }).click();
  await expect(page.locator(".billing-product")).toHaveCount(1);
  await expect(page.locator(".billing-product")).toContainText("通用 1 次");
  await expect(page.locator(".billing-product")).toContainText("9.90");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("训练包结算明示次数与VIP，开通弹窗默认选纯真题月卡并列明组合", async ({
  page,
}) => {
  await openPricing(page);
  await page
    .locator(".billing-product.featured")
    .getByRole("button", { name: "购买训练包" })
    .click();
  const checkout = page.getByRole("dialog");
  await expect(checkout).toContainText("文字 4 次 + 语音 4 次 + 视频 2 次");
  await expect(checkout).toContainText("VIP 30 天");
  await expect(checkout).toContainText("59.90");
  await checkout.getByRole("button", { name: "Close", exact: true }).click();
  await page
    .getByRole("region", { name: "VIP会员开通入口" })
    .getByRole("button")
    .click();
  const modal = page.getByRole("dialog");
  await expect(modal.locator(".vip-plan-options button")).toHaveCount(5);
  await expect(
    modal.locator(".vip-plan-options button.selected"),
  ).toContainText("真题VIP月卡");
  await expect(modal.locator(".vip-order-summary")).toContainText("29.90");
  await modal
    .locator(".vip-plan-options button")
    .filter({ hasText: "7天启航包" })
    .click();
  await expect(
    modal.locator(".vip-plan-options button.selected"),
  ).toContainText("文字 1 次 + 语音 1 次 + 视频 1 次 + VIP 7 天");
  await expect(modal.locator(".vip-order-summary")).toContainText("19.90");
  await expect(modal).toContainText("不自动续费，不按月补发");
});

test("老用户看到首单限制原因且不能点击购买新手礼包", async ({ page }) => {
  await openPricing(page, true);
  const offer = page
    .locator(".billing-product")
    .filter({ hasText: "新手7天启航包" });
  await expect(offer).toContainText("新用户首单");
  await expect(offer).toContainText("退款后不恢复资格");
  await expect(offer.getByRole("button")).toBeDisabled();
  await expect(
    page.locator(".billing-product.featured").getByRole("button"),
  ).toBeEnabled();
});

test("不同长度限购说明下，同一行购买按钮底部对齐", async ({ page }) => {
  await openPricing(page, true);
  await expect(page.locator(".billing-product")).toHaveCount(4);
  await page.setViewportSize({width:1680,height:1000});
  const rows = await page.locator(".billing-product").evaluateAll((nodes) =>
    nodes.map((node) => {
      const card = node.getBoundingClientRect();
      const button = node
        .querySelector(".billing-product-action button")!
        .getBoundingClientRect();
      return { top: Math.round(card.top), bottom: button.bottom };
    }),
  );
  const grouped = new Map<number, number[]>();
  for (const row of rows)
    grouped.set(row.top, [...(grouped.get(row.top) || []), row.bottom]);
  expect(Math.max(...[...grouped.values()].map(row => row.length))).toBe(4);
  for (const bottoms of grouped.values())
    expect(Math.max(...bottoms) - Math.min(...bottoms)).toBeLessThanOrEqual(1);
  const trial = page
    .locator(".billing-product")
    .filter({ hasText: "新手体验包" });
  await expect(trial.getByRole("button")).toBeDisabled();
});
