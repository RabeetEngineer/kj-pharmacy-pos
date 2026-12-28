import { describe, expect, it } from 'vitest';
import { toPaisa } from '@/lib/money';
import { buildWhatsAppReminderUrl, formatPkWhatsAppPhone, getAgingBucket } from './index';

describe('khata aging buckets', () => {
  const ref = '2026-12-28';

  it('classifies 0-30, 31-60, and 60+ day aging buckets accurately', () => {
    expect(getAgingBucket('2026-12-20', ref)).toBe('0-30');
    expect(getAgingBucket('2026-11-28', ref)).toBe('0-30'); // 30d
    expect(getAgingBucket('2026-11-27', ref)).toBe('31-60'); // 31d
    expect(getAgingBucket('2026-10-29', ref)).toBe('31-60'); // 60d
    expect(getAgingBucket('2026-10-28', ref)).toBe('60+'); // 61d
  });
});

describe('WhatsApp PK phone formatter & reminder URL', () => {
  it('formats Pakistani mobile numbers into 92XXXXXXXXXX format', () => {
    expect(formatPkWhatsAppPhone('0300-1234567')).toBe('923001234567');
    expect(formatPkWhatsAppPhone('+92 321 7654321')).toBe('923217654321');
    expect(formatPkWhatsAppPhone('3331234567')).toBe('923331234567');
  });

  it('builds a valid wa.me reminder link containing the formatted balance', () => {
    const url = buildWhatsAppReminderUrl({
      phone: '0300-9876543',
      customerName: 'Bilal Khan',
      pharmacyName: 'Al-Shifa Pharmacy',
      balancePaisa: toPaisa('2450.50'),
    });
    expect(url).toContain('https://wa.me/923009876543?text=');
    expect(decodeURIComponent(url)).toContain('PKR 2,450.50');
    expect(decodeURIComponent(url)).toContain('Bilal Khan');
  });
});
