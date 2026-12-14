import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * 供应商代号：简单的两位数字编码，按顺序递增（01、02、03……）。
 *
 * 工单 #21：原来的自动代号是 SUP- 加一串随机字母数字（如 SUP-MWDLE0JBVPWH），
 * 又长又难记。改为纯数字顺序号：
 * - 1 → "01"，9 → "09"，10 → "10"，超过 99 后自然变成 "100"、"101"（至少两位）。
 * - 生成新代号时取现有数字代号的最大值 + 1，避免和已有代号撞车。
 * - 历史格式 SUP-002 这类「SUP- + 纯数字」也按数字 2 计入最大值，
 *   避免新代号和它语义重复；SUP-HUOSHUI、SUP-MWDLE… 等非数字代号不计入。
 */
export function formatSupplierCode(n: number): string {
  return String(n).padStart(2, '0');
}

/** 把一个代号解析成数字序号；不是数字型代号时返回 null。 */
export function numericCodeValue(code: string): number | null {
  const t = (code || '').trim();
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  const m = /^SUP-0*(\d+)$/i.exec(t);
  if (m) return parseInt(m[1], 10);
  return null;
}

/** 根据现有全部代号算出下一个代号（最大数字序号 + 1）。 */
export function nextSupplierCode(existingCodes: string[]): string {
  let max = 0;
  for (const c of existingCodes) {
    const v = numericCodeValue(c);
    if (v !== null && v > max) max = v;
  }
  return formatSupplierCode(max + 1);
}

/** 查 suppliers 表全部代号，算出下一个可用的数字代号。 */
export async function fetchNextSupplierCode(supabase: SupabaseClient): Promise<string> {
  const { data, error } = await supabase.from('suppliers').select('code');
  if (error) throw new Error(error.message);
  return nextSupplierCode((data || []).map((r: any) => String(r.code || '')));
}
