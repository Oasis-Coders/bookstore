import { describe, it, expect } from 'vitest';
import { formatInvoiceNo } from '../lib/invoice-number';

describe('formatInvoiceNo', () => {
  it('keeps the C prefix (工单 #23)', () => {
    expect(formatInvoiceNo('C260001', 'abc123')).toBe('C260001');
  });
  it('strips only the legacy SAL- prefix', () => {
    expect(formatInvoiceNo('SAL-123', 'abc123')).toBe('123');
  });
  it('falls back to the first 6 chars of the id when no sale number', () => {
    expect(formatInvoiceNo(null, 'abcdef99')).toBe('abcdef');
    expect(formatInvoiceNo('', 'abcdef99')).toBe('abcdef');
  });
});
