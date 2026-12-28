import { describe, expect, it } from 'vitest';
import { toPaisa } from '@/lib/money';
import { calcProfitLossSummary } from './index';

describe('profit, loss & margin calculation (integer paisa)', () => {
  it('computes exact COGS, Gross Profit, Margin %, and Top Medicines', () => {
    const summary = calcProfitLossSummary(
      [
        {
          billType: 'SALE',
          paymentMode: 'CASH',
          grossPaisa: toPaisa('1000.00'),
          discountPaisa: toPaisa('100.00'),
          taxPaisa: toPaisa('0.00'),
          netPayablePaisa: toPaisa('900.00'),
        },
        {
          billType: 'SALE',
          paymentMode: 'UDHAAR',
          grossPaisa: toPaisa('500.00'),
          discountPaisa: toPaisa('0.00'),
          taxPaisa: toPaisa('90.00'),
          netPayablePaisa: toPaisa('590.00'),
        },
      ],
      [
        {
          medicineName: 'Augmentin 625mg',
          qtyBaseUnits: 10,
          unitPricePaisa: toPaisa('100.00'),
          costPriceSnapshotPaisa: toPaisa('70.00'),
          discountPaisa: toPaisa('100.00'),
          taxPaisa: 0,
          lineTotalPaisa: toPaisa('900.00'),
        },
        {
          medicineName: 'Surbex-Z',
          qtyBaseUnits: 20,
          unitPricePaisa: toPaisa('25.00'),
          costPriceSnapshotPaisa: toPaisa('18.00'),
          discountPaisa: 0,
          taxPaisa: toPaisa('90.00'),
          lineTotalPaisa: toPaisa('590.00'),
        },
      ],
    );

    // Net ex-tax = 900 + 500 = 1400.00 (140000 paisa)
    // COGS = (10 * 70) + (20 * 18) = 700 + 360 = 1060.00 (106000 paisa)
    // Gross Profit = 1400 - 1060 = 340.00 (34000 paisa)
    // Margin % = (340 / 1400) * 100 = 24.29%
    expect(summary.netSalesPaisa).toBe(149000);
    expect(summary.cogsPaisa).toBe(106000);
    expect(summary.grossProfitPaisa).toBe(34000);
    expect(summary.marginPercent).toBe(24.29);
    expect(summary.cashPaisa).toBe(90000);
    expect(summary.udhaarPaisa).toBe(59000);
    expect(summary.exemptSalesPaisa).toBe(90000);
    expect(summary.taxedSalesPaisa).toBe(59000);
    expect(summary.topMedicines[0]?.medicineName).toBe('Augmentin 625mg');
  });
});
