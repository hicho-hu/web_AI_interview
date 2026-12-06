import { expect, it } from 'vitest';
import { groupProducts, productCategory, purchaseGroups } from '../src/features/billing/catalog';
import type { Product } from '../src/types/domain';

const product = (code: string, kind: Product['kind']): Product => ({
  code,
  kind,
  name: code,
  amount_minor: 100,
  credits: 1,
  currency: 'CNY',
});

it('groups published packages as single, monthly, quarterly, yearly, then other bundles', () => {
  const grouped = groupProducts([
    product('BUNDLE', 'PACK'),
    product('ANNUAL', 'YEAR'),
    product('QUARTERLY', 'QUARTER'),
    product('MONTHLY_CARD', 'MONTH'),
    product('ONE', 'SINGLE'),
  ]);
  expect(grouped.map((group) => group.label)).toEqual(['次卡', '月卡', '季卡', '年卡', '组合套餐']);
  expect(grouped.map((group) => group.items[0].code)).toEqual([
    'ONE',
    'MONTHLY_CARD',
    'QUARTERLY',
    'ANNUAL',
    'BUNDLE',
  ]);
});

it('keeps legacy catalog entries in the one-time or bundle category', () => {
  expect(productCategory(product('SINGLE', undefined))).toBe('SINGLE');
  expect(productCategory(product('MONTHLY', undefined))).toBe('MONTH');
  expect(productCategory(product('PACK_10', undefined))).toBe('PACK');
});


it('keeps combined training and VIP offers visible together and separates pure VIP and top-ups', () => {
  const groups = purchaseGroups([
    { ...product('STARTER', 'PACK'), credits: 3, vip_days: 7, amount_minor: 1990 },
    { ...product('PACK_10', 'MONTH'), credits: 10, vip_days: 30, amount_minor: 5990 },
    { ...product('MONTHLY', 'QUARTER'), credits: 20, vip_days: 90, amount_minor: 12900 },
    { ...product('VIP_MONTHLY', 'MONTH'), credits: 0, vip_days: 30 },
    product('SINGLE', 'SINGLE'),
  ]);
  expect(groups.map(group => group.kind)).toEqual(['TRAINING', 'VIP', 'SINGLE']);
  expect(groups[0].items.map(item => item.code)).toEqual(['STARTER', 'PACK_10', 'MONTHLY']);
  expect(groups[1].items[0].code).toBe('VIP_MONTHLY');
  expect(groups[2].items[0].code).toBe('SINGLE');
});
