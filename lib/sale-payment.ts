// 改单页：选了付款方式 = 已经付款，待付自动变已付（工单 #15）。
// 纯函数，方便单元测试；UI 里由 handleMethodChange 调用。

export type PaymentStatus = 'paid' | 'pending';

/** 选付款方式后应有的付款状态。未选（''）不改变状态。 */
export function resolvePaymentStatusAfterMethodChange(
  currentStatus: PaymentStatus,
  newMethod: string,
): PaymentStatus {
  if (newMethod !== '' && currentStatus === 'pending') return 'paid';
  return currentStatus;
}

// 工单 #22：最近销售里支付方式的标示规则——
// 只有「未选」（payment_method 为空）才用红色提醒；已选的支付方式用绿色。
export type PaymentMethodTone = 'danger' | 'success';

export function paymentMethodTone(paymentMethod?: string | null): PaymentMethodTone {
  return paymentMethod ? 'success' : 'danger';
}

export function isPaymentMethodUnchosen(paymentMethod?: string | null): boolean {
  return paymentMethodTone(paymentMethod) === 'danger';
}
