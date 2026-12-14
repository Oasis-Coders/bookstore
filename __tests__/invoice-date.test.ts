import { describe, it, expect } from 'vitest';
import { formatCalendarDate } from '../lib/dates';

// 工单 #25：发票购买日期在温哥华时区比销售列表早一天
// （new Date('YYYY-MM-DD') 按 UTC 午夜解析，本地时区显示会前移一天）
describe('formatCalendarDate', () => {
  it('英文 locale：2026-12-14 显示为 14/12/2026', () => {
    expect(formatCalendarDate('2026-12-14', 'en-GB')).toBe('14/12/2026');
  });
  it('中文 locale：2026-12-14 显示为 2026/12/14', () => {
    expect(formatCalendarDate('2026-12-14', 'zh-CN')).toBe('2026/12/14');
  });
  it('旧写法在温哥华时区会早一天，新写法不会', () => {
    // 旧写法：new Date('2026-12-14').toLocaleDateString('en-GB') 在
    // America/Vancouver 下得到 13/12/2026 —— 这就是工单 #25 的 bug。
    const naive = new Date('2026-12-14').toLocaleDateString('en-GB', { timeZone: 'America/Vancouver' });
    expect(naive).toBe('13/12/2026');
    expect(formatCalendarDate('2026-12-14', 'en-GB')).toBe('14/12/2026');
  });
  it('旧单日期 2026-12-09 同样正确', () => {
    expect(formatCalendarDate('2026-12-09', 'en-GB')).toBe('09/12/2026');
    expect(formatCalendarDate('2026-12-09', 'zh-CN')).toBe('2026/12/9');
  });
});
