import { describe, expect, it } from 'vitest';
import { isPaymentMethodUnchosen, paymentMethodTone } from '../lib/sale-payment';

// 工单 #22：最近销售里只有「未选」用红色，已选支付方式用绿色
describe('paymentMethodTone (ticket #22)', () => {
  it('未选（空值）时为 danger / 红色提醒', () => {
    expect(paymentMethodTone(null)).toBe('danger');
    expect(paymentMethodTone(undefined)).toBe('danger');
    expect(paymentMethodTone('')).toBe('danger');
    expect(isPaymentMethodUnchosen(null)).toBe(true);
  });

  it('已选任意支付方式时为 success / 绿色', () => {
    for (const method of ['cash', 'card', 'bank_transfer', 'shopify', 'paypal', 'mix', 'other']) {
      expect(paymentMethodTone(method)).toBe('success');
      expect(isPaymentMethodUnchosen(method)).toBe(false);
    }
  });
});
