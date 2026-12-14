import { describe, it, expect } from 'vitest';

// 工单 #24：发票号按年份自动重置（C + 两位年份 + 4 位序号，如 C270001）。
// 取号逻辑在数据库函数 public.generate_sale_number() 里（见
// supabase/migrations/20261214000001_sale_number_yearly_reset.sql），
// 这里用同样的规则做一份纯函数镜像，锁定格式约定：
// - 年份取开单当天的两位年份，当年号段内 MAX + 1；
// - 每年 1 月 1 日自动从 0001 重新开始；
// - 旧的 C100xxx 单号不在当年号段内，不影响取号。
function nextSaleNumber(existing: string[], forDate: Date): string {
  // 用 UTC 取年份：入参是“日期”（如 '2028-01-01' 按 UTC 解析），与 SQL 里
  // to_char(date, 'YY') 的日期语义一致，避免本地时区把 1 月 1 日算回上一年。
  const yy = String(forDate.getUTCFullYear() % 100).padStart(2, '0');
  const prefix = `C${yy}`;
  let max = 0;
  for (const n of existing) {
    const m = new RegExp(`^${prefix}(\\d{4})$`).exec(n);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  const next = max + 1;
  if (next > 9999) throw new Error(`本年度单号已用完（${prefix}9999），请联系管理员`);
  return `${prefix}${String(next).padStart(4, '0')}`;
}

describe('nextSaleNumber（工单 #24：按年份自动重置）', () => {
  it('新一年第一张单从 0001 开始', () => {
    expect(nextSaleNumber([], new Date('2027-01-05'))).toBe('C270001');
    expect(nextSaleNumber([], new Date('2028-01-01'))).toBe('C280001');
  });
  it('同一年内序号递增', () => {
    expect(nextSaleNumber(['C270001'], new Date('2027-03-02'))).toBe('C270002');
    expect(nextSaleNumber(['C270001', 'C270042'], new Date('2027-03-02'))).toBe('C270043');
  });
  it('跨年自动重置，不受上一年序号影响', () => {
    expect(nextSaleNumber(['C270999'], new Date('2028-01-01'))).toBe('C280001');
    expect(nextSaleNumber(['C261234'], new Date('2027-01-01'))).toBe('C270001');
  });
  it('旧的 C100xxx 单号不参与当年取号', () => {
    expect(nextSaleNumber(['C100050', 'C100049'], new Date('2026-12-14'))).toBe('C260001');
    expect(nextSaleNumber(['C100050', 'C260003'], new Date('2026-12-14'))).toBe('C260004');
  });
  it('只算当年号段：别的年份、别的格式都不计入', () => {
    expect(nextSaleNumber(['C260099', 'C270005', 'SAL-20270101-120000-ABC'], new Date('2027-06-01'))).toBe('C270006');
  });
  it('一年超过 9999 张单时报错而不是溢出', () => {
    expect(() => nextSaleNumber(['C279999'], new Date('2027-12-31'))).toThrow('单号已用完');
  });
  it('单号格式固定是 C + 两位年份 + 4 位序号', () => {
    expect(nextSaleNumber([], new Date('2027-01-05'))).toMatch(/^C27\d{4}$/);
    expect(nextSaleNumber([], new Date('2030-01-05'))).toMatch(/^C30\d{4}$/);
  });
});
