import { expect, it } from 'vitest';
import { demoEligibility } from '../src/features/billing/eligibility';
import type { BillingOrder } from '../src/types/domain';

it('limits newcomer offers to the registration window and never restores them after a refund', () => {
  const start = Date.UTC(2026, 11, 6);
  const user = { created_at: new Date(start).toISOString() };
  const offer = { new_user_only: true, new_user_window_days: 7 };
  expect(demoEligibility(user, [], offer, start + 7 * 86400000 - 1).can_purchase).toBe(true);
  expect(demoEligibility(user, [], offer, start + 7 * 86400000).can_purchase).toBe(false);
  const paid = { status: 'REFUNDED', paid_at: new Date(start).toISOString() } as BillingOrder;
  expect(demoEligibility(user, [paid], offer, start).can_purchase).toBe(false);
  expect(demoEligibility(user, [paid], { new_user_only: false }, start + 365 * 86400000).can_purchase).toBe(true);
});
