// 纯 YYYY-MM-DD 日历日期（不带时间）的格式化。
// 工单 #25：new Date('YYYY-MM-DD') 会被 JS 当作 UTC 午夜解析，
// 再用 toLocaleDateString 按本地时区显示时，UTC 以西的时区（如温哥华 UTC-8）
// 就会显示成前一天。统一用 timeZone: 'UTC' 格式化，显示的日期永远和存入的一致。

export function formatCalendarDate(dateStr: string, locale: string): string {
  return new Date(dateStr).toLocaleDateString(locale, { timeZone: 'UTC' });
}
