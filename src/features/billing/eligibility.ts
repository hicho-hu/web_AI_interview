import type { BillingOrder, Product, User } from '../../types/domain';

// Demo-mode parity only. Live eligibility is always returned and enforced by the backend.
export function demoEligibility(user: Pick<User, 'created_at'>, orders: BillingOrder[], product: Pick<Product, 'new_user_only' | 'new_user_window_days'>, at = Date.now()) {
  if (!product.new_user_only) return { can_purchase: true, purchase_restriction: null };
  if (orders.some(order => order.paid_at || order.status === 'PAID' || order.status === 'REFUNDED'))
    return { can_purchase: false, purchase_restriction: '新手礼包仅限从未成功支付的用户购买，退款后不恢复资格' };
  const days = product.new_user_window_days || 7;
  const created = new Date(user.created_at).getTime();
  if (!Number.isFinite(created) || at >= created + days * 86400000)
    return { can_purchase: false, purchase_restriction: `新手礼包仅限注册${days}天内购买，你已超过新手期限` };
  return { can_purchase: true, purchase_restriction: null };
}
