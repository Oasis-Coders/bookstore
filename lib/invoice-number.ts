// 发票上显示的编号：销售单号原样显示，保留 C 前缀（如 C260001）。
// 只有历史遗留的 SAL- 前缀才去掉；单号缺失时用销售 id 前 6 位兜底。
export function formatInvoiceNo(
  saleNumber: string | null | undefined,
  fallbackId: string,
): string {
  const n = (saleNumber || '').trim();
  if (n) return n.replace(/^SAL-/, '');
  return fallbackId.slice(0, 6);
}
