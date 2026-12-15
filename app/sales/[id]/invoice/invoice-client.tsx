'use client';

import { useEffect, useState } from 'react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { formatCalendarDate } from '@/lib/dates';
import { formatInvoiceNo } from '@/lib/invoice-number';

export function InvoiceClient({ saleId, isAdmin, canEdit }: { saleId: string; isAdmin?: boolean; canEdit?: boolean }) {
  const [id] = useState<string>(saleId);
  const [sale, setSale] = useState<any>(null);
  const [lines, setLines] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [wasEdited, setWasEdited] = useState(false);

  // Follow the UI language (same source as lib/i18n context): zh -> zh-CN, en -> en-GB
  const uiLocale: 'zh-CN' | 'en-GB' = (() => {
    if (typeof document === 'undefined') return 'zh-CN';
    const cookie = document.cookie.split('; ').find((r) => r.trim().startsWith('lang='))?.split('=')[1];
    if (cookie === 'en') return 'en-GB';
    if (cookie === 'zh') return 'zh-CN';
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('lang') : null;
    if (stored === 'en') return 'en-GB';
    return 'zh-CN';
  })();
  const isZh = uiLocale === 'zh-CN';
  const fmtGBP = (n: number) => new Intl.NumberFormat(uiLocale, { style: 'currency', currency: 'GBP' }).format(n);
  const payMethodLabel: Record<string, string> = {
    cash: isZh ? '现金' : 'Cash',
    card: isZh ? '刷卡' : 'Card',
    bank_transfer: isZh ? '银行转账' : 'Bank Transfer',
    shopify: 'Shopify',
    paypal: 'PayPal',
    mix: isZh ? '混合' : 'Mix',
    deferral: isZh ? '挂账' : 'Deferral',
    other: isZh ? '其他' : 'Other',
  };
  const mixArr = Array.isArray((sale as any)?.payment_mix) ? (sale as any).payment_mix : [];
  const mixText = mixArr.map((m: any) => {
    const l = payMethodLabel[String(m.method)] || String(m.method).replace('_', ' ');
    return `${l} ${fmtGBP(Number(m.amount))}`;
  }).join(isZh ? ' ＋ ' : ' + ');

  useEffect(() => {
    if (!id) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError('Supabase not configured');
      setLoading(false);
      return;
    }
    (async () => {
      const { data: saleData, error: saleErr } = await supabase.from('sales_transactions').select('*').eq('id', id).single();
      if (saleErr || !saleData) {
        setError('Invoice not found');
        setLoading(false);
        return;
      }
      setSale(saleData);
      const { data: lineData } = await supabase.from('sales_transaction_lines').select('*, books(id, title, sku, category)').eq('sale_id', id);
      setLines(lineData || []);
      // 改过的单打标记📌
      try {
        const { count } = await supabase.from('sale_edits').select('id', { count: 'exact', head: true }).eq('sale_id', id);
        setWasEdited((count || 0) > 0);
      } catch {}
      setLoading(false);
    })();
  }, [id]);

  if (loading) return <div className="p-10 text-[12px] text-[#7e84ad]">{isZh ? '发票加载中…' : 'Loading invoice…'}</div>;
  if (error) return <div className="p-10 text-[12px] text-red-600">{isZh ? '找不到发票' : 'Invoice not found'}</div>;
  if (!sale) return <div className="p-10 text-[12px]">{isZh ? '未找到' : 'Not found'}</div>;

  // 发票编号保留销售单号原样（含 C 前缀，如 C260001；工单 #23）。
  const invoiceNo = formatInvoiceNo(sale.sale_number, sale.id);
  // sale_date 是纯 YYYY-MM-DD 日历日期：用 formatCalendarDate 按 UTC 格式化，
  // 避免本地时区把它显示成前一天（工单 #25）。
  const purchaseDate = sale.sale_date
    ? formatCalendarDate(sale.sale_date, uiLocale)
    : new Date(sale.sold_at).toLocaleDateString(uiLocale);
  const customerName = sale.customer_name || '';
  const paymentMethod = sale.payment_method || null;

  let bookSubtotal = 0;
  const enriched = (lines || []).map((l: any, idx: number) => {
    const qty = Number(l.quantity);
    const unit = Number(l.unit_price);
    const discPct = Number(l.discount_percent || 0);
    const discAmt = Number(l.discount_amount || 0);
    const gross = qty * unit;
    let discount = discAmt;
    if (discPct > 0 && discAmt === 0) discount = gross * discPct / 100;
    const net = gross - discount;
    bookSubtotal += net;
    const catRaw = (l.books?.category || '').trim();
    const skuRaw = (l.books?.sku || '').trim();
    // Clearance/gift books use code "Sales" (stored as SKU, category often empty)
    const isClearance = catRaw.toLowerCase() === 'sales' || skuRaw.toLowerCase() === 'sales';
    return {
      idx: idx+1,
      cat: isZh && isClearance ? '特价' : (skuRaw || catRaw.slice(0,8) || '-'),
      title: l.books?.title || 'Unknown Book',
      qty,
      unit,
      discPct,
      discAmt: discount,
      net,
      gross,
    };
  });

  const globalDisc = Number(sale.discount_amount || 0);
  const totalGross = enriched.reduce((s:number, e:any)=>s+e.gross, 0);
  // If global discount exists and no per-line discount, keep bookSubtotal as gross, will subtract globally in totals
  // For display, we keep per-line discounts as is, and show global discount separately
  const bookSubtotalAfterGlobal = Math.max(0, bookSubtotal - (enriched.every((e:any)=>e.discAmt===0) ? globalDisc : 0));
  const effectiveBookTotal = enriched.every((e:any)=>e.discAmt===0) ? (totalGross - globalDisc > 0 ? totalGross - globalDisc : bookSubtotalAfterGlobal) : bookSubtotal;

  const shipping = Number((sale as any).shipping_cost || 0);
  const total = (enriched.every((e:any)=>e.discAmt===0) ? Math.max(0, totalGross - globalDisc) : bookSubtotal) + shipping;
  const displayBookSubtotal = enriched.every((e:any)=>e.discAmt===0) ? totalGross : bookSubtotal;

  return (
    <div className="min-h-screen bg-white text-[#1a1c40] print:bg-white">
      <style>{`@page { size: A4; margin: 10mm 12mm; } @media print { .no-print { display:none } body { -webkit-print-color-adjust: exact } }`}</style>
      <div className="mx-auto max-w-[820px] p-4 sm:p-6 print:p-0 font-serif">
        <div className="flex justify-between items-start border-b-2 border-cocm-ink pb-3 print:pb-2">
          <div>
            <h1 className="text-[20px] print:text-[18px] font-bold tracking-tight">COCM Bookshop <span className="text-[13px] print:text-[12px] font-semibold text-[#6d72a0]">活水书房</span></h1>
            <div className="mt-1 text-[10px] print:text-[9.5px] leading-snug text-[#7e84ad]">
              <p>Address: 2 Padstow Avenue, Milton Keynes, MK6 2ES</p>
              <p>Website: https://shop.cocm.org.uk/ · Email: bookroom@cocm.org.uk</p>
              <p>UK Charity No: 1135892 · Company No: 7106567</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-[#7e84ad] uppercase tracking-widest">{isZh ? '发票编号' : 'Invoice No'}</p>
            <p className="text-[20px] font-bold">{invoiceNo}</p>
            {wasEdited && <p className="mt-1"><span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">📌{isZh ? '已改单' : 'Edited'}</span></p>}
          </div>
        </div>

        <div className="mt-4 print:mt-3 grid grid-cols-2 gap-8 text-[12px] print:text-[11px]">
          <div>
            <p className="text-[11px] text-[#7e84ad] uppercase tracking-widest">{isZh ? '购买日期' : 'Purchase Date'}</p>
            <p className="mt-1">{purchaseDate}</p>
            {customerName && <><p className="mt-3 text-[11px] text-[#7e84ad] uppercase tracking-widest">{isZh ? '客户' : 'Customer'}</p><p className="mt-1">{customerName}</p></>}
          </div>
          <div className="text-right">
            <p className="text-[11px] text-[#7e84ad] uppercase tracking-widest">{isZh ? '付款方式' : 'Payment Method'}</p>
            <p className="mt-1 capitalize">{paymentMethod ? (payMethodLabel[paymentMethod] || paymentMethod.replace('_',' ')) : (isZh ? '未选' : 'Not chosen')}</p>
            {mixText && <p className="mt-1 text-[11px] text-[#6d72a0]">{mixText}</p>}
            {sale.payment_status === 'pending' && <p className="mt-1 text-[11px] text-cocm-red">{isZh ? '待付' : 'Pending'}</p>}
          </div>
        </div>

        <div className="mt-5 print:mt-3 border border-cocm-ink/20 rounded-[8px] overflow-hidden">
          <table className="w-full text-[12px] print:text-[11px] border-collapse">
            <thead>
              <tr className="bg-[#f6f3ee] text-left text-[11px] text-[#6d72a0]">
                <th className="py-1.5 print:py-1 px-3 font-semibold w-[32px]">#</th>
                <th className="py-1.5 print:py-1 px-2 font-semibold w-[70px]">{isZh ? 'CAT/代号' : 'CAT'}</th>
                <th className="py-1.5 print:py-1 px-3 font-semibold">{isZh ? '书名' : 'Book Name'}</th>
                <th className="py-1.5 print:py-1 px-2 font-semibold text-right w-[52px]">{isZh ? '数量' : 'Qty'}</th>
                <th className="py-1.5 print:py-1 px-2 font-semibold text-right w-[72px]">{isZh ? '单价' : 'Price £'}</th>
                <th className="py-1.5 print:py-1 px-2 font-semibold text-right w-[64px]">{isZh ? '折扣' : 'Disc.'}</th>
                <th className="py-1.5 print:py-1 px-3 font-semibold text-right w-[88px]">{isZh ? '小计' : 'Subtotal £'}</th>
              </tr>
            </thead>
            <tbody>
              {enriched.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-[#9aa0bd]">{isZh ? '本次销售无商品' : 'No items in this sale'}</td></tr>}
              {enriched.map((e:any)=>(
                <tr key={e.idx} className="border-t border-[#ece8e0]">
                  <td className="py-1.5 print:py-1 px-3">{e.idx}</td>
                  <td className="py-1.5 print:py-1 px-2 font-mono text-[11px]">{e.cat}</td>
                  <td className="py-1.5 print:py-1 px-3">{e.title}</td>
                  <td className="py-1.5 print:py-1 px-2 text-right">{e.qty}</td>
                  <td className="py-1.5 print:py-1 px-2 text-right tabular-nums">{fmtGBP(e.unit)}</td>
                  <td className="py-1.5 print:py-1 px-2 text-right tabular-nums">{e.discPct>0 ? `${e.discPct}%` : (e.discAmt>0 ? fmtGBP(e.discAmt) : '-')}</td>
                  <td className="py-1.5 print:py-1 px-3 text-right tabular-nums font-medium">{fmtGBP(e.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-3 print:mt-2 flex justify-end">
          <div className="w-[280px] text-[12.5px] print:text-[12px] space-y-2 print:space-y-1">
            <div className="flex justify-between py-1"><span className="text-[#6d72a0]">{isZh ? '图书小计' : 'Book Subtotal'}</span><span className="font-medium tabular-nums">{fmtGBP(displayBookSubtotal)}</span></div>
            {globalDisc > 0 && enriched.every((e:any)=>e.discAmt===0) && (
              <div className="flex justify-between py-1 text-cocm-red"><span>{isZh ? '折扣' : 'Discount'} {totalGross>0 ? `${Math.round(globalDisc/totalGross*100)}%` : ''}</span><span className="tabular-nums">-{fmtGBP(globalDisc)}</span></div>
            )}
            <div className="flex justify-between py-1"><span className="text-[#6d72a0]">{isZh ? '邮费' : 'P & P Cost'}</span><span className="tabular-nums">{fmtGBP(shipping)}</span></div>
            <div className="flex justify-between py-1.5 print:py-1 border-t-2 border-cocm-ink font-bold text-[14px] print:text-[13px] mt-1 print:mt-0.5"><span>{isZh ? '总计：' : 'Total:'}</span><span className="tabular-nums">{fmtGBP(total)}</span></div>
          </div>
        </div>

        <div className="mt-6 print:mt-3 rounded-[10px] bg-cocm-paper border border-[#ece5d6] p-3 print:p-2 text-[11.5px] print:text-[10.5px] leading-relaxed print:leading-snug text-[#3c4070]">
          <p className="font-semibold text-cocm-ink mb-1">{isZh ? '付款方式' : 'Payment Method'}</p>
          <p>{isZh ? '支票付款：抬头请写 COCM' : 'By cheque: Please make cheque payable to COCM'}</p>
          <p>{isZh ? '请在支票背面注明发票编号' : 'Please quote Invoice No. on the back of the cheque'}</p>
          <p className="mt-1 print:mt-0.5">{isZh ? '银行转账：' : 'By bank transfer:'}</p>
          <p>{isZh ? '账户名：COCM' : 'Account name: COCM'}</p>
          <p>{isZh ? '账号：00025186；银行代码：40-52-40' : 'Account no: 00025186 ; Sort code: 40-52-40'}</p>
          <p>{isZh ? '转账时请以发票编号作为备注。' : 'Please quote your invoice number as reference when transferring payment.'}</p>
        </div>

        <div className="no-print mt-8 flex gap-2 flex-wrap">
          <button onClick={()=>window.print()} className="whitespace-nowrap rounded-full bg-cocm-ink text-white px-5 h-9 text-[13px]">{isZh ? '打印' : 'Print'}</button>
          <button onClick={()=>window.print()} className="whitespace-nowrap rounded-full border border-cocm-ink/20 px-5 h-9 text-[13px]">{isZh ? '保存为 PDF' : 'Save as PDF'}</button>
          {(canEdit ?? isAdmin) && (
            <a href={`/sales/${id}/edit`} className="whitespace-nowrap rounded-full bg-cocm-red text-white px-5 h-9 inline-flex items-center text-[13px]">{isZh ? '改单' : 'Edit Sale'}</a>
          )}
          <a href="/sales" className="whitespace-nowrap rounded-full border border-cocm-ink/20 px-5 h-9 inline-flex items-center text-[13px]">{isZh ? '返回销售' : 'Back to Sales'}</a>
        </div>
      </div>
    </div>
  );
}
