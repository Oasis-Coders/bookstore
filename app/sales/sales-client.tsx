'use client';

import { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Card, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { AppShell } from '@/components/layout/app-shell';
import { BookAutocomplete } from '@/components/ui/book-autocomplete';
import { useT } from '@/lib/i18n/use-t';
import { round2 } from '@/lib/utils';
import { paymentMethodTone } from '@/lib/sale-payment';
import { createSale } from './actions';

type CartItem = { id: string; title: string; qty: number; price: number; shelf_position?: string; sku?: string; stock?: number };

type RecentSale = { id: string; sale_number: string; subtotal: number; discount_amount?: number; total?: number; payment_method?: string | null; payment_mix?: any; payment_status?: string; customer_name?: string; sold_at: string; net_total?: number };

const PAYMENT_LABELS: Record<string, { zh: string; en: string }> = {
  cash: { zh: '现金', en: 'Cash' },
  card: { zh: '刷卡', en: 'Card' },
  bank_transfer: { zh: '银行转账', en: 'Bank Transfer' },
  shopify: { zh: '网付', en: 'Shopify' },
  paypal: { zh: 'PayPal', en: 'PayPal' },
  mix: { zh: '混合', en: 'Mix' },
  deferral: { zh: '挂账', en: 'Deferral' },
  other: { zh: '其他', en: 'Other' },
};

// 2A: 混合支付可用的子方式（不含 mix 自身）
const MIX_SUB_METHODS = ['cash', 'card', 'bank_transfer', 'shopify', 'paypal', 'other'];

export function SalesClient({ books, recentSales, stockMap, isAdmin, canEdit, editedSaleIds, onlyEdited, salesQuery, spareMap }: { books?: any[]; recentSales?: RecentSale[]; stockMap?: Record<string, number>; isAdmin?: boolean; canEdit?: boolean; editedSaleIds?: string[]; onlyEdited?: boolean; salesQuery?: string; spareMap?: Record<string, string> } = { books: [], recentSales: [], stockMap: {}, isAdmin: false, canEdit: false, editedSaleIds: [], onlyEdited: false, salesQuery: '' }) {
  const editedSet = new Set(editedSaleIds || []);
  const { tt, lang } = useT();
  const isZh = lang === 'zh';
  const router = useRouter();

  const goSale = (saleId: string) => {
    // Everyone can view the invoice; content editing (改单 button) is staff+ since 2026-10-07
    router.push(`/sales/${saleId}/invoice`);
  };
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedBookId, setSelectedBookId] = useState('');
  const [scanInput, setScanInput] = useState('');
  const [selling, setSelling] = useState(false);
  const [msg, setMsg] = useState('');

  /** 扫码/输入解析：SKU 精确 → 备用条码精确 → 书名/SKU 模糊 → 备用条码模糊 */
  const resolveScan = (raw: string): any | null => {
    const q = raw.trim().toLowerCase();
    if (!q) return null;
    let found = books?.find((b: any) => b.sku.toLowerCase() === q);
    if (!found && spareMap) {
      const digits = q.replace(/\D/g, '');
      for (const [code, bookId] of Object.entries(spareMap)) {
        if (code.toLowerCase() === q || (digits && code.replace(/\D/g, '') === digits)) {
          found = books?.find((b: any) => b.id === bookId);
          break;
        }
      }
    }
    if (!found) found = books?.find((b: any) => b.title.toLowerCase().includes(q) || b.sku.toLowerCase().includes(q));
    if (!found && spareMap) {
      for (const [code, bookId] of Object.entries(spareMap)) {
        if (code.toLowerCase().includes(q)) {
          found = books?.find((b: any) => b.id === bookId);
          break;
        }
      }
    }
    return found || null;
  };

  const submitScan = () => {
    const found = resolveScan(scanInput);
    if (found) {
      addBookById(found.id);
      setScanInput('');
      setMsg('');
    } else if (scanInput.trim()) {
      setMsg(isZh ? `未找到图书：${scanInput.trim()}` : `No book found: ${scanInput.trim()}`);
    }
  };
  
  // Default to today, set in an effect to avoid hydration mismatch (server/client date may differ)
  const [saleDate, setSaleDate] = useState('');
  useEffect(() => { setSaleDate(new Date().toISOString().slice(0,10)); }, []);
  const [discountPercent, setDiscountPercent] = useState('0');
  const [shippingCost, setShippingCost] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentStatus, setPaymentStatus] = useState('paid');
  // 2A: 混合支付 = 恰好两种付款方式，金额之和 = 应付
  const [mixA, setMixA] = useState('cash');
  const [mixB, setMixB] = useState('card');
  const [mixAmtA, setMixAmtA] = useState('');
  const [mixAmtB, setMixAmtB] = useState('');
  // 2B: 待付时清空付款方式（显示"未选"），切回已付时恢复默认
  const handleStatusChange = (v: string) => {
    setPaymentStatus(v);
    if (v === 'pending') setPaymentMethod('');
    else if (paymentMethod === '') setPaymentMethod('cash');
  };
  const [customerName, setCustomerName] = useState('');
  const [notes, setNotes] = useState('');

  const total = cart.reduce((s, i) => s + i.qty * i.price, 0);
  const discountPctNum = Math.min(100, Math.max(0, Number(discountPercent || 0)));
  const discountAmount = total * discountPctNum / 100;
  const shippingNum = Math.max(0, Number(shippingCost || 0));
  const netTotal = Math.max(0, total - discountAmount + shippingNum);
  const totalQty = cart.reduce((s,i)=>s+i.qty,0);

  // 2A: 混合支付 = 恰好两种付款方式，金额之和 = 应付金额
  const mixSum = Number(mixAmtA || 0) + Number(mixAmtB || 0);
  const mixValid = paymentMethod === 'mix'
    ? (mixA !== '' && mixB !== '' && mixA !== mixB && Number(mixAmtA) > 0 && Number(mixAmtB) > 0 && Math.abs(mixSum - netTotal) < 0.005)
    : true;

  const addBookById = (bookId: string) => {
    const found = books?.find((b: any) => b.id === bookId);
    if (!found) return;
    const stock = stockMap?.[found.id] ?? (found as any).quantity_on_hand ?? 999;
    // zero / insufficient stock blocking
    if (stock <= 0) {
      alert(isZh ? `《${found.title}》当前库存为 0，加不上。请先盘点或进货。` : `"${found.title}" has 0 stock and cannot be added. Please check inventory.`);
      return;
    }
    // check existing
    const existing = cart.find(c=>c.id===found.id);
    if (existing) {
      if (existing.qty + 1 > stock) {
        alert(isZh ? `《${found.title}》库存只有 ${stock} 本，已加了 ${existing.qty} 本，加不上更多了。` : `"${found.title}" only has ${stock} in stock, you already added ${existing.qty}. Cannot add more.`);
        return;
      }
      setCart(cart.map(c=>c.id===found.id ? {...c, qty: c.qty+1} : c));
    } else {
      setCart([...cart, { id: found.id, title: found.title, qty: 1, price: round2(found.current_price || 10), shelf_position: found.shelf_position, sku: found.sku, stock }]);
    }
    setSelectedBookId('');
  };

  const removeItem = (id: string) => setCart(cart.filter(c => c.id !== id));
  const updateQty = (id: string, qty: number) => {
    if (qty <= 0) { setCart(cart.filter(c => c.id !== id)); return; }
    const item = cart.find(c => c.id === id);
    const stock = item?.stock ?? 999;
    if (qty > stock) {
      alert(isZh ? `《${item?.title}》库存只有 ${stock} 本，加不上 ${qty} 本。` : `"${item?.title}" only has ${stock} in stock, cannot set to ${qty}.`);
      return;
    }
    setCart(cart.map(c => c.id === id ? { ...c, qty } : c));
  };
  const updatePrice = (id: string, price: number) => {
    setCart(cart.map(c => c.id === id ? { ...c, price: round2(Math.max(0, price)) } : c));
  };

  const handleConfirm = async () => {
    if (cart.length === 0) return;
    // 2A: 混合支付校验
    if (paymentMethod === 'mix' && !mixValid) {
      const reason = mixA === mixB
        ? (isZh ? '混合支付的两种付款方式不能相同' : 'The two mix payment methods must differ')
        : (isZh ? `混合支付需填写两种付款方式，且金额之和 (£${mixSum.toFixed(2)}) 必须等于应付 £${netTotal.toFixed(2)}` : `Mix payment needs two methods whose amounts (£${mixSum.toFixed(2)}) add up to £${netTotal.toFixed(2)}`);
      setMsg(reason);
      return;
    }
    setSelling(true);
    setMsg('');
    try {
      const fd = new FormData();
      fd.set('items_json', JSON.stringify(cart.map(c => ({ 
        book_id: c.id, 
        quantity: c.qty,
        unit_price: c.price,
      }))));
      fd.set('sale_date', saleDate);
      fd.set('discount', String(discountAmount));
      fd.set('discount_percent', String(discountPctNum));
      // 2B: 待付 → 付款方式清空（后端存 NULL）
      fd.set('payment_method', paymentMethod || '');
      fd.set('payment_status', paymentStatus);
      if (paymentMethod === 'mix') {
        fd.set('payment_mix', JSON.stringify([
          { method: mixA, amount: round2(mixAmtA) },
          { method: mixB, amount: round2(mixAmtB) },
        ]));
      }
      fd.set('customer_name', customerName);
      fd.set('notes', notes);
      fd.set('shipping_cost', String(shippingNum));
      const result = await createSale(fd);
      if ((result as any)?.success) {
        setMsg(isZh ? `销售成功 ${totalQty}本/${cart.length}种 已出库` : `Sale completed ${totalQty} pcs/${cart.length} titles`);
        setCart([]);
        setCustomerName('');
        setNotes('');
        setDiscountPercent('0');
        setShippingCost('0');
        setMixAmtA('');
        setMixAmtB('');
        window.location.reload();
      } else {
        setMsg((result as any)?.error || (isZh ? '销售失败' : 'Sale failed'));
      }
    } catch (e: any) {
      setMsg(e.message || (isZh ? '销售失败' : 'Sale failed'));
    } finally {
      setSelling(false);
    }
  };

  const handlePrintInvoice = (sale: RecentSale) => {
    window.open(`/sales/${sale.id}/invoice`, '_blank');
  };
  const handleEdit = (sale: RecentSale) => {
    window.location.href = `/sales/${sale.id}/edit`;
  };

  return (
    <AppShell title={tt('sales.title')} titleZh={tt('sales.title')} eyebrow={tt('sales.eyebrow')}>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>{tt('sales.newSale')}</CardTitle>
          <p className="mt-1 text-[12px] text-[#5b5f94]">{tt('sales.newSaleHint')}</p>

          {msg && <div role="status" aria-live="polite" className={`mt-3 rounded-[12px] px-3 py-2 text-[12px] ${msg.includes('失败') || msg.toLowerCase().includes('fail') || msg.includes('不足') || msg.includes('未找到') || msg.toLowerCase().includes('no book found') ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>{msg}</div>}

          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sale-date" className="text-[11px] font-medium">{isZh ? '销售日期' : 'Sale Date'} *</label>
                <Input id="sale-date" type="date" value={saleDate} onChange={e => setSaleDate(e.target.value)} className="mt-1" />
              </div>
              <div>
                <label htmlFor="discount-pct" className="text-[11px] font-medium">{isZh ? '折扣 %（如20=八折）' : 'Discount % (e.g. 20=20% off)'}</label>
                <div className="mt-1 flex gap-2">
                  <Input id="discount-pct" type="number" inputMode="decimal" min="0" max="100" step="1" value={discountPercent} onChange={e => setDiscountPercent(e.target.value)} placeholder="0" className="flex-1" />
                  <span className="flex h-10 items-center rounded-[12px] bg-cocm-paper px-3 text-[11px] text-[#5b5f94]">{discountPctNum>0 ? `-£${discountAmount.toFixed(2)}` : '0%'}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="payment-method" className="text-[11px] font-medium">{isZh ? '付款方式' : 'Payment Method'}</label>
                <select id="payment-method" value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)} className="mt-1 flex h-10 w-full rounded-[12px] border border-cocm-ink/15 bg-white px-3 text-[12px] text-cocm-ink">
                  {paymentStatus === 'pending' && <option value="">{isZh ? '未选' : 'Not chosen'}</option>}
                  <option value="cash">{isZh ? '现金' : 'Cash'}</option>
                  <option value="card">{isZh ? '刷卡' : 'Card'}</option>
                  <option value="bank_transfer">{isZh ? '银行转账' : 'Bank Transfer'}</option>
                  <option value="shopify">{isZh ? '网付' : 'Shopify'}</option>
                  <option value="paypal">PayPal</option>
                  <option value="mix">{isZh ? '混合（两种）' : 'Mix (two methods)'}</option>
                </select>
              </div>
              <div>
                <label htmlFor="payment-status" className="text-[11px] font-medium">{isZh ? '状态' : 'Status'}</label>
                <select id="payment-status" value={paymentStatus} onChange={e => handleStatusChange(e.target.value)} className="mt-1 flex h-10 w-full rounded-[12px] border border-cocm-ink/15 bg-white px-3 text-[12px] text-cocm-ink">
                  <option value="paid">{isZh ? '已付' : 'Paid'}</option>
                  <option value="pending">{isZh ? '待付' : 'Pending'}</option>
                </select>
              </div>
            </div>
            {paymentMethod === 'mix' && (
              <div className="rounded-[12px] border border-cocm-ink/15 bg-cocm-paper/50 p-3">
                <p className="text-[11px] font-semibold text-cocm-ink">{isZh ? '混合支付：填写两种付款方式及金额（合计须等于应付）' : 'Mix payment: two methods, amounts must add up to the total'}</p>
                <div className="mt-2 grid grid-cols-1 gap-2">
                  <div className="flex gap-2">
                    <select value={mixA} onChange={e => setMixA(e.target.value)} aria-label={isZh ? '付款方式一' : 'Method 1'} className="h-10 w-[124px] shrink-0 rounded-[10px] border border-cocm-ink/15 bg-white px-2 text-[12px] text-cocm-ink">
                      {MIX_SUB_METHODS.map(m => <option key={m} value={m}>{isZh ? PAYMENT_LABELS[m].zh : PAYMENT_LABELS[m].en}</option>)}
                    </select>
                    <input type="number" inputMode="decimal" min="0" step="0.01" value={mixAmtA} onChange={e => setMixAmtA(e.target.value)} placeholder="£" aria-label={isZh ? '金额一' : 'Amount 1'} className="h-10 min-w-0 flex-1 rounded-[10px] border border-cocm-ink/15 bg-white px-2 text-[12px]" />
                  </div>
                  <div className="flex gap-2">
                    <select value={mixB} onChange={e => setMixB(e.target.value)} aria-label={isZh ? '付款方式二' : 'Method 2'} className="h-10 w-[124px] shrink-0 rounded-[10px] border border-cocm-ink/15 bg-white px-2 text-[12px] text-cocm-ink">
                      {MIX_SUB_METHODS.map(m => <option key={m} value={m}>{isZh ? PAYMENT_LABELS[m].zh : PAYMENT_LABELS[m].en}</option>)}
                    </select>
                    <input type="number" inputMode="decimal" min="0" step="0.01" value={mixAmtB} onChange={e => setMixAmtB(e.target.value)} placeholder="£" aria-label={isZh ? '金额二' : 'Amount 2'} className="h-10 min-w-0 flex-1 rounded-[10px] border border-cocm-ink/15 bg-white px-2 text-[12px]" />
                  </div>
                </div>
                <p className={`mt-1.5 text-[11px] ${mixValid ? 'text-green-700' : 'text-cocm-red'}`}>
                  {isZh ? `合计 £${mixSum.toFixed(2)} / 应付 £${netTotal.toFixed(2)}` : `Sum £${mixSum.toFixed(2)} / Due £${netTotal.toFixed(2)}`}
                  {!mixValid && (isZh ? ' — 金额之和必须等于应付' : ' — must equal the total due')}
                </p>
              </div>
            )}

            <div>
              <label htmlFor="customer-name" className="text-[11px] font-medium">{isZh ? '购书人（人名/网单号/教会/团契）' : 'Customer (Name/Order No/Church/Fellowship)'} </label>
              <Input id="customer-name" name="customer" autoComplete="off" value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder={isZh ? '人名、网单号、教会...' : 'Name, order no, church...'} className="mt-1" />
            </div>

            <div className="rounded-[16px] border border-dashed border-cocm-ink/20 p-4">
              <label htmlFor="sales-book-picker" className="text-[11px] font-semibold">{isZh ? '选择图书（输入缩小范围，显示书架位置）' : 'Select Book (type to filter, shows shelf location)'}</label>
              <BookAutocomplete id="sales-book-picker" books={books || []} value={selectedBookId} onChange={(id) => { if (id) addBookById(id); }} isZh={isZh} spareMap={spareMap} placeholder={isZh ? '输入书名/代号/备用条码...' : 'Type title/sku/spare barcode...'} />
              <div className="mt-2 flex gap-2">
                <Input value={scanInput} onChange={e => setScanInput(e.target.value)} placeholder={tt('sales.scanPlaceholder')} className="flex-1 text-[11px]" onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (e.nativeEvent.isComposing || e.keyCode === 229) return; submitScan(); } }} />
                <Button variant="secondary" size="sm" onClick={submitScan}>{tt('sales.add')}</Button>
              </div>

              <div className="mt-3 flex items-center justify-between text-[11px] text-[#5b5f94]">
                <span>{isZh ? `已选 ${cart.length} 种 / 共 ${totalQty} 本` : `${cart.length} titles / ${totalQty} pcs selected`}</span>
                {cart.length>0 && <button onClick={()=>{ if (window.confirm(isZh ? '确定要清空购物车吗？' : 'Clear the cart?')) setCart([]); }} className="text-red-500 hover:text-red-700">{isZh ? '清空' : 'Clear'}</button>}
              </div>

              <div className="mt-2 space-y-2 max-h-[360px] overflow-y-auto pr-1">
                {cart.map((item, idx) => (
                  <div key={item.id} className="rounded-[12px] bg-cocm-paper px-3 py-2.5 text-[12px]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cocm-ink text-[10px] text-white">{idx+1}</span>
                        <div className="min-w-0">
                          <p className="font-medium leading-snug">{item.title} <span className="text-[#5b5f94] text-[10px]">({item.sku})</span></p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {item.shelf_position && <span className="inline-flex whitespace-nowrap text-[10px] bg-white px-1.5 py-0.5 rounded-full border">{item.shelf_position}</span>}
                            {item.stock !== undefined && item.stock <= 2 && <span className={`text-[10px] ${item.stock===0 ? 'text-red-600' : 'text-amber-600'}`}>{item.stock===0 ? (isZh ? '零库存' : '0 stock') : (isZh ? `还剩 ${item.stock} 本` : `${item.stock} left`)}</span>}
                          </div>
                        </div>
                      </div>
                      <button onClick={() => removeItem(item.id)} aria-label={isZh ? `删除《${item.title}》` : `Remove ${item.title}`} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-[18px] text-red-400 hover:bg-red-50 hover:text-red-600">×</button>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-cocm-ink/10 pt-2">
                      <div className="flex items-center gap-1">
                        <button onClick={() => updateQty(item.id, item.qty - 1)} aria-label={isZh ? `减少《${item.title}》数量` : `Decrease quantity of ${item.title}`} className="h-9 w-9 rounded-[8px] bg-white text-[14px] hover:bg-[#edeffb]">-</button>
                        <span className="w-7 text-center font-semibold">{item.qty}</span>
                        <button onClick={() => updateQty(item.id, item.qty + 1)} aria-label={isZh ? `增加《${item.title}》数量` : `Increase quantity of ${item.title}`} className="h-9 w-9 rounded-[8px] bg-white text-[14px] hover:bg-[#edeffb]">+</button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-[#5b5f94]">{isZh ? '单价 £' : '£'}</span>
                        <Input value={String(item.price)} inputMode="decimal" onChange={e=>updatePrice(item.id, Number(e.target.value)||0)} className="h-8 w-[72px] text-[12px] px-1.5" title={isZh ? '清仓/赠送可手动改价' : 'Clearance/gift - edit price'} />
                      </div>
                      <span className="min-w-[64px] text-right font-semibold tabular-nums">£{(item.qty * item.price).toFixed(2)}</span>
                    </div>
                  </div>
                ))}
                {cart.length === 0 && <p className="py-4 text-center text-[12px] text-[#5b5f94]">{isZh ? '购物车为空，选书添加' : 'Cart empty, select books to add'}</p>}
              </div>

              <div className="mt-4 space-y-1 border-t border-cocm-ink/10 pt-3">
                <div className="flex items-center justify-between text-[12px]"><span>{isZh ? '小计' : 'Subtotal'}</span><span>£{total.toFixed(2)}</span></div>
                {discountPctNum > 0 && <div className="flex items-center justify-between text-[12px] text-cocm-red"><span>{isZh ? `折扣 ${discountPctNum}%` : `Discount ${discountPctNum}%`}</span><span>-£{discountAmount.toFixed(2)}</span></div>}
                <div className="flex items-center justify-between text-[12px]">
                  <label htmlFor="shipping-cost" className="text-[#5b5f94]">{isZh ? '邮费（网购单邮寄费，会打印在发票 P&P 处）' : 'Postage (online orders, shows on invoice as P&P)'}</label>
                  <div className="flex items-center gap-1">
                    <span className="text-[#5b5f94]">£</span>
                    <Input id="shipping-cost" type="number" inputMode="decimal" min="0" step="0.01" value={shippingCost} onChange={e => setShippingCost(e.target.value)} placeholder="0.00" className="h-8 w-[84px] text-right text-[12px]" />
                  </div>
                </div>
                <div className="flex items-center justify-between font-semibold"><span className="text-[13px]">{tt('sales.total')}</span><span className="font-serif text-[18px]">£{netTotal.toFixed(2)}</span></div>
              </div>

              <Button className="mt-3 w-full" onClick={handleConfirm} disabled={selling || cart.length === 0}>{selling ? (isZh ? '处理中…' : 'Processing…') : tt('sales.confirmSale')}</Button>
              <p className="mt-2 text-center text-[11px] text-[#5b5f94]">{isZh ? '库存为 0 的书加不上，会弹窗提醒。' : 'Books with 0 stock cannot be added — you will see an alert.'}</p>
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardTitle className="flex items-center justify-between">{isZh ? '最近销售' : 'Recent Sales'} <span className="text-[11px] font-normal text-[#5b5f94]">{isZh ? '按单号降序 • 点任意一单查看发票/改单' : 'By sale no. descending • tap a sale to view invoice/edit'}</span></CardTitle>
            <div className="mt-3 flex gap-2">
              <Link href={onlyEdited ? '/sales' : '/sales?edited=1'} className={`inline-flex h-9 items-center rounded-[10px] px-3 text-[12px] font-semibold ${onlyEdited ? 'bg-amber-100 text-amber-800' : 'border border-cocm-ink/15 text-[#5b5f94] hover:bg-cocm-paper'}`}>📌{isZh ? '只看改过单' : 'Edited only'}</Link>
            </div>
            <form method="GET" action="/sales" className="mt-3 flex gap-2">
              {onlyEdited && <input type="hidden" name="edited" value="1" />}
              <Input name="q" defaultValue={salesQuery || ''} placeholder={isZh ? '搜单号 / 购书人…' : 'Search sale no. / buyer…'} className="h-9 flex-1 text-[12px]" aria-label={isZh ? '搜索销售' : 'Search sales'} />
              <Button type="submit" variant="ghost" size="sm" className="h-9 rounded-[10px]">{isZh ? '搜索' : 'Search'}</Button>
              {salesQuery && <Link href="/sales"><Button type="button" variant="ghost" size="sm" className="h-9 rounded-[10px]">{isZh ? '清除' : 'Clear'}</Button></Link>}
            </form>
            <div className="mt-3 space-y-2">
              {onlyEdited && (!recentSales || recentSales.length === 0) && (
                <p className="rounded-[10px] bg-cocm-paper px-3 py-4 text-center text-[12px] text-[#5b5f94]">{isZh ? '还没有改过单的记录' : 'No edited sales yet'}</p>
              )}
              {(recentSales && recentSales.length > 0 ? recentSales : []).map((s: any) => {
                const net = Number(s.net_total ?? (Number(s.subtotal || s.total || 0) - Number(s.discount_amount || 0)));
                // 2B: 待付且未选付款方式 → 显示"未选"
                const pm = s.payment_method
                  ? (PAYMENT_LABELS[String(s.payment_method)] || { zh: String(s.payment_method), en: String(s.payment_method) })
                  : { zh: '未选', en: 'Not chosen' };
                // #22: 只有「未选」用红色提醒，已选的支付方式用绿色
                const pmTone = paymentMethodTone(s.payment_method);
                const pmTextClass = pmTone === 'danger' ? 'font-semibold text-red-600' : 'font-semibold text-green-700';
                // 2A: 混合明细
                const mixArr = Array.isArray(s.payment_mix) ? s.payment_mix : [];
                const mixText = mixArr.map((m: any) => {
                  const l = PAYMENT_LABELS[String(m.method)] || { zh: String(m.method), en: String(m.method) };
                  return `${isZh ? l.zh : l.en} £${Number(m.amount).toFixed(2)}`;
                }).join(' + ');
                return (
                <div key={s.id} role="link" tabIndex={0} onClick={() => goSale(s.id)} onKeyDown={e => { if (e.key === 'Enter') goSale(s.id); }} className="flex items-center justify-between gap-2 rounded-[12px] border border-cocm-ink/5 px-3 py-2 text-[12px] cursor-pointer hover:bg-cocm-paper/60" title={isZh ? '查看发票' : 'View invoice'}>
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-cocm-red underline decoration-dotted underline-offset-2">{s.sale_number}{editedSet.has(s.id) && <span className="ml-1.5 inline-block rounded-full bg-amber-100 px-1.5 py-0.5 align-middle font-sans text-[10px] font-semibold text-amber-800 no-underline">📌{isZh ? '已改单' : 'Edited'}</span>}</p>
                    <p className="text-[11px] text-[#5b5f94]">{s.sold_at} • <span className={pmTextClass}>{isZh ? pm.zh : pm.en}</span>{s.payment_status === 'pending' ? (isZh ? '（待付）' : ' (pending)') : ''} {s.customer_name ? `• ${s.customer_name}` : ''}</p>
                    {mixText && <p className="text-[11px] text-cocm-ink">{mixText}</p>}
                  </div>
                  <div className="text-right flex shrink-0 items-center gap-2" onClick={e => e.stopPropagation()}>
                    <div>
                      <p>£{net.toFixed(2)}</p>
                      <Badge variant={pmTone === 'danger' ? 'active' : 'default'} className={pmTone === 'danger' ? 'text-[10px]' : 'text-[10px] bg-green-100 text-green-800'}>{isZh ? pm.zh : pm.en}</Badge>
                    </div>
                    <Button size="sm" variant="ghost" className="h-7 text-[10px]" onClick={() => handlePrintInvoice(s)}>{isZh ? '发票' : 'Invoice'}</Button>
                    {(canEdit ?? isAdmin) && <Button size="sm" variant="ghost" className="h-7 text-[10px] text-cocm-red" onClick={() => handleEdit(s)}>{isZh ? '改单' : 'Edit'}</Button>}
                  </div>
                </div>
              );})}
            </div>
          </Card>

          <Card>
            <CardTitle>{isZh ? '改单说明' : 'Correcting Sales'}</CardTitle>
            <div className="mt-2 text-[11px] text-[#5b5f94] space-y-1.5 leading-relaxed">
              <p>{isZh ? '• 确认前：直接在左侧购物车点 × 删除或改数量/改价。' : '• Before confirm: Remove via × or adjust qty/price in cart.'}</p>
              <p>{isZh ? '• 确认后改单：点最近销售的改单，改书/数量/价格/客户/付款，填原因保存，库存会原子返还重扣，失败回滚。' : '• After confirm: Click Edit, change books/qty/price/customer/payment, enter reason, stock restores atomically, rollback on failure.'}</p>
              <p>{isZh ? '• 清仓/赠送（代号 Sales）：加入购物车后直接在单价框改价即可，系统按改后价开票。' : '• Clearance/gift (code Sales): Edit price in cart, invoice uses edited price.'}</p>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
