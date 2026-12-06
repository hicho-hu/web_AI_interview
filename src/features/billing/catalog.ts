import type { Product } from '../../types/domain';

const categoryOrder = ['SINGLE', 'MONTH', 'QUARTER', 'YEAR', 'PACK'] as const;
export const categoryLabels: Record<(typeof categoryOrder)[number], string> = {
  SINGLE: '次卡',
  MONTH: '月卡',
  QUARTER: '季卡',
  YEAR: '年卡',
  PACK: '组合套餐',
};

export function productCategory(product: Product) {
  if (product.kind && categoryOrder.includes(product.kind)) return product.kind;
  if (product.code === 'SINGLE') return 'SINGLE';
  if (product.code === 'MONTHLY') return 'MONTH';
  return 'PACK';
}

export function groupProducts(products: Product[]) {
  return categoryOrder
    .map((kind) => ({
      kind,
      label: categoryLabels[kind],
      items: products.filter((product) => productCategory(product) === kind),
    }))
    .filter((group) => group.items.length > 0);
}


// Training bundles stay together even when they include VIP access.
export function purchaseGroups(products: Product[]) {
  const definitions = [
    { kind: 'TRAINING', label: '求职训练包', matches: (p: Product) => p.credits > 0 && (p.kind !== 'SINGLE' || !!p.vip_days) },
    { kind: 'VIP', label: '真题VIP', matches: (p: Product) => p.credits === 0 && (p.vip_days || 0) > 0 },
    { kind: 'SINGLE', label: '按次补充', matches: (p: Product) => p.credits > 0 && p.kind === 'SINGLE' && !p.vip_days },
  ];
  return definitions.map(({ kind, label, matches }) => ({
    kind, label,
    items: products.filter(matches).sort((a, b) => a.amount_minor - b.amount_minor || a.code.localeCompare(b.code)),
  })).filter(group => group.items.length > 0);
}
