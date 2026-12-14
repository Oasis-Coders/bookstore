import { describe, it, expect } from 'vitest';
import { formatSupplierCode, numericCodeValue, nextSupplierCode } from '../lib/supplier-code';

describe('formatSupplierCode', () => {
  it('pads single digits to two digits', () => {
    expect(formatSupplierCode(1)).toBe('01');
    expect(formatSupplierCode(9)).toBe('09');
  });
  it('keeps two digits as-is', () => {
    expect(formatSupplierCode(10)).toBe('10');
    expect(formatSupplierCode(58)).toBe('58');
    expect(formatSupplierCode(99)).toBe('99');
  });
  it('grows naturally past 99', () => {
    expect(formatSupplierCode(100)).toBe('100');
  });
});

describe('numericCodeValue', () => {
  it('parses plain numeric codes', () => {
    expect(numericCodeValue('01')).toBe(1);
    expect(numericCodeValue('07')).toBe(7);
    expect(numericCodeValue('42')).toBe(42);
  });
  it('parses legacy SUP-<digits> codes', () => {
    expect(numericCodeValue('SUP-002')).toBe(2);
    expect(numericCodeValue('SUP-001')).toBe(1);
  });
  it('returns null for non-numeric legacy codes', () => {
    expect(numericCodeValue('SUP-MWDLE0JBVPWH')).toBeNull();
    expect(numericCodeValue('SUP-HUOSHUI')).toBeNull();
    expect(numericCodeValue('SUP-DEMO-001')).toBeNull();
    expect(numericCodeValue('')).toBeNull();
  });
});

describe('nextSupplierCode', () => {
  it('starts at 01 when there are no numeric codes', () => {
    expect(nextSupplierCode([])).toBe('01');
    expect(nextSupplierCode(['SUP-HUOSHUI', 'SUP-MWDLE0JBVPWH'])).toBe('01');
  });
  it('returns max + 1 as a two-digit code', () => {
    expect(nextSupplierCode(['01', '02', '03'])).toBe('04');
    expect(nextSupplierCode(['01', '09'])).toBe('10');
    expect(nextSupplierCode(['58', '00'])).toBe('59');
  });
  it('counts legacy SUP-002 towards the maximum', () => {
    expect(nextSupplierCode(['SUP-002'])).toBe('03');
    expect(nextSupplierCode(['SUP-002', '01'])).toBe('03');
  });
  it('ignores gaps and always uses the maximum', () => {
    expect(nextSupplierCode(['01', '05'])).toBe('06');
  });
});
