import { formatPaisa, type Paisa } from '@/lib/money';

/**
 * Khata / Udhaar feature module (Phase 4: Aging buckets, PK WhatsApp reminders, Ledger).
 */
export type AgingBucket = '0-30' | '31-60' | '60+';

export function getAgingBucket(
  lastDebitDateIso: string | null | undefined,
  referenceDateIso: string,
): AgingBucket {
  if (!lastDebitDateIso) return '0-30';
  const last = new Date(`${lastDebitDateIso.slice(0, 10)}T00:00:00Z`).getTime();
  const ref = new Date(`${referenceDateIso.slice(0, 10)}T00:00:00Z`).getTime();
  const days = Math.max(0, Math.floor((ref - last) / (1000 * 60 * 60 * 24)));
  if (days <= 30) return '0-30';
  if (days <= 60) return '31-60';
  return '60+';
}

/**
 * Normalizes Pakistani phone numbers into international wa.me format (e.g. 0300-1234567 -> 923001234567).
 */
export function formatPkWhatsAppPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('92')) return digits;
  if (digits.startsWith('0')) return `92${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith('3')) return `92${digits}`;
  return digits;
}

/**
 * Builds a zero-API-cost WhatsApp reminder URL with a polite English/Urdu balance message.
 */
export function buildWhatsAppReminderUrl(params: {
  phone: string;
  customerName: string;
  pharmacyName: string;
  balancePaisa: Paisa;
}): string {
  const formattedPhone = formatPkWhatsAppPhone(params.phone);
  const formattedBalance = formatPaisa(params.balancePaisa);
  const message = `Assalam-o-Alaikum ${params.customerName}, reminder from ${params.pharmacyName}: your pending Udhaar balance is ${formattedBalance}. Kindly clear at your convenience. Shukriya!`;
  return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`;
}

export interface CustomerRow {
  id: string;
  pharmacy_id: string;
  name: string;
  phone: string | null;
  address: string | null;
  credit_limit: number | string;
  current_balance: number | string;
  is_active: boolean;
  created_at: string;
}

export interface CustomerLedgerRow {
  id: string;
  customer_id: string;
  entry_type: 'SALE_CREDIT' | 'PAYMENT_RECEIVED' | 'RETURN_CREDIT' | 'OPENING';
  debit_amount: number | string;
  credit_amount: number | string;
  balance_after: number | string;
  payment_method: string | null;
  note: string | null;
  created_at: string;
}
