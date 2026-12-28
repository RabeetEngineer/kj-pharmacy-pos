/**
 * DRAP GS1 DataMatrix 2D Barcode Parser (S.R.O. 963(I)/2026)
 *
 * Supports:
 * - Parenthesized format: (01)08964001201012(10)AG9421(17)280430(21)SN12345
 * - FNC1 / ASCII 29 (\x1d) delimited format: 010896400120101210AG9421\x1d1728043021SN12345
 * - Plain 1D EAN-13 / UPC barcode fallback
 */

export interface Gs1ParseResult {
  isGs1: boolean;
  raw: string;
  gtin?: string;
  batchNumber?: string;
  /** ISO date YYYY-MM-DD */
  expiryDate?: string;
  serialNumber?: string;
  /** Fallback barcode string for plain 1D scans */
  fallbackBarcode?: string;
}

/**
 * Converts GS1 YYMMDD expiry date into ISO YYYY-MM-DD.
 * Per GS1 spec, DD = "00" means the last day of that month (handles leap years).
 */
export function parseGs1ExpiryDate(yymmdd: string): string | undefined {
  if (!/^\d{6}$/.test(yymmdd)) return undefined;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  const dd = Number(yymmdd.slice(4, 6));

  if (mm < 1 || mm > 12) return undefined;
  const fullYear = 2000 + yy;
  const lastDayOfMonth = new Date(Date.UTC(fullYear, mm, 0)).getUTCDate();
  const resolvedDay = dd === 0 ? lastDayOfMonth : dd;
  if (resolvedDay < 1 || resolvedDay > lastDayOfMonth) return undefined;

  return `${String(fullYear).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(resolvedDay).padStart(2, '0')}`;
}

export function parseGs1Barcode(rawInput: string): Gs1ParseResult {
  const raw = rawInput.trim();
  if (!raw) {
    return { isGs1: false, raw: '' };
  }

  // Case 1: Parenthesized GS1 AIs e.g. (01)08964001201012(10)BATCH(17)280430(21)SER123
  if (/\(\d{2}\)/.test(raw)) {
    const result: Gs1ParseResult = { isGs1: false, raw };
    const aiRegex = /\((\d{2})\)([^(]+)/g;
    let match: RegExpExecArray | null;
    while ((match = aiRegex.exec(raw)) !== null) {
      const ai = match[1];
      const value = (match[2] ?? '').replace(/\x1d/g, '').trim();
      if (ai === '01' && /^\d{14}$/.test(value)) {
        result.gtin = value;
        result.isGs1 = true;
      } else if (ai === '10' && value) {
        result.batchNumber = value.toUpperCase();
        result.isGs1 = true;
      } else if (ai === '17' && /^\d{6}$/.test(value)) {
        const exp = parseGs1ExpiryDate(value);
        if (exp) {
          result.expiryDate = exp;
          result.isGs1 = true;
        }
      } else if (ai === '21' && value) {
        result.serialNumber = value;
        result.isGs1 = true;
      }
    }
    if (result.isGs1) {
      return result;
    }
  }

  // Case 2: Raw FNC1 (\x1d) GS1 DataMatrix stream (optionally prefixed with ]d2)
  const stripped = raw.replace(/^\]d2/, '');
  if (stripped.startsWith('01') && stripped.length >= 16) {
    const result: Gs1ParseResult = { isGs1: false, raw };
    let pos = 0;

    while (pos < stripped.length) {
      // Skip group separator ASCII 29 (\x1d)
      if (stripped.charCodeAt(pos) === 29) {
        pos += 1;
        continue;
      }

      const ai = stripped.slice(pos, pos + 2);
      if (ai === '01' && pos + 16 <= stripped.length) {
        const gtin = stripped.slice(pos + 2, pos + 16);
        if (/^\d{14}$/.test(gtin)) {
          result.gtin = gtin;
          result.isGs1 = true;
          pos += 16;
          continue;
        }
      }

      if (ai === '17' && pos + 8 <= stripped.length) {
        const expRaw = stripped.slice(pos + 2, pos + 8);
        const exp = parseGs1ExpiryDate(expRaw);
        if (exp) {
          result.expiryDate = exp;
          result.isGs1 = true;
          pos += 8;
          continue;
        }
      }

      if (ai === '10' || ai === '21') {
        const nextGs = stripped.indexOf('\x1d', pos + 2);
        const valueEnd = nextGs === -1 ? stripped.length : nextGs;
        const value = stripped.slice(pos + 2, valueEnd).trim();
        if (ai === '10' && value) {
          result.batchNumber = value.toUpperCase();
          result.isGs1 = true;
        } else if (ai === '21' && value) {
          result.serialNumber = value;
          result.isGs1 = true;
        }
        pos = nextGs === -1 ? stripped.length : nextGs + 1;
        continue;
      }

      // Unrecognized AI token — stop parsing further
      break;
    }

    if (result.isGs1) {
      return result;
    }
  }

  // Case 3: Plain 1D barcode / EAN-13 fallback
  return {
    isGs1: false,
    raw,
    fallbackBarcode: raw,
  };
}

/**
 * Matches a medicine barcode against a GS1 GTIN-14 (also handles leading-zero EAN-13 equivalence).
 */
export function doesBarcodeMatchGtin(medicineBarcode: string | null, gtin: string): boolean {
  if (!medicineBarcode) return false;
  const cleanMed = medicineBarcode.replace(/\D/g, '');
  const cleanGtin = gtin.replace(/\D/g, '');
  if (!cleanMed || !cleanGtin) return false;
  return (
    cleanMed === cleanGtin ||
    cleanMed.padStart(14, '0') === cleanGtin.padStart(14, '0')
  );
}
