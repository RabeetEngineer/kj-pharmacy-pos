import { toPaisa, type Paisa } from '@/lib/money';
import type { UnitConfig } from '@/lib/units';

export type UnitBadgeType = 'Tab' | 'Box' | 'Cap' | 'Bot';

export interface PosSampleRow {
  id: string;
  code: string;
  medicineName: string;
  rxType: 'Rx' | 'OTC';
  saltFormula: string;
  company: string;
  rack: string;
  batchNumber: string;
  expiryDate: string; // YYYY-MM-DD
  stockBaseUnits: number;
  reorderLevel: number;
  unitBadge: UnitBadgeType;
  unitConfig: UnitConfig;
  qty: number;
  ratePaisa: Paisa;
  discountPercent: number;
  taxPercent: number;
  isBlocked?: boolean;
}

export const REFERENCE_TODAY = '2026-12-28';

export const SAMPLE_POS_ROWS: PosSampleRow[] = [
  {
    id: 'row-1',
    code: '8964001201',
    medicineName: 'Augmentin 625mg Tablet',
    rxType: 'Rx',
    saltFormula: 'Co-Amoxiclav 625mg (Amoxicillin + Clavulanic Acid)',
    company: 'GSK Pakistan',
    rack: 'A-04',
    batchNumber: 'AG-9421',
    expiryDate: '2028-04-30',
    stockBaseUnits: 420,
    reorderLevel: 60,
    unitBadge: 'Box',
    unitConfig: {
      packUnit: 'Box',
      stripUnit: 'Strip',
      baseUnit: 'Tab',
      unitsPerStrip: 6,
      stripsPerBox: 1,
    },
    qty: 2,
    ratePaisa: toPaisa(495.0),
    discountPercent: 5,
    taxPercent: 0,
  },
  {
    id: 'row-2',
    code: '8964002318',
    medicineName: 'Panadol Extra 500/65mg',
    rxType: 'OTC',
    saltFormula: 'Paracetamol 500mg + Caffeine 65mg',
    company: 'Haleon Pakistan',
    rack: 'B-02',
    batchNumber: 'PN-7710',
    expiryDate: '2027-05-15',
    stockBaseUnits: 640,
    reorderLevel: 100,
    unitBadge: 'Tab',
    unitConfig: {
      packUnit: 'Box',
      stripUnit: 'Strip',
      baseUnit: 'Tab',
      unitsPerStrip: 10,
      stripsPerBox: 20,
    },
    qty: 20,
    ratePaisa: toPaisa(4.5),
    discountPercent: 0,
    taxPercent: 0,
  },
  {
    id: 'row-3',
    code: '8964005412',
    medicineName: 'Risek 40mg Capsule',
    rxType: 'Rx',
    saltFormula: 'Omeprazole 40mg',
    company: 'Getz Pharma',
    rack: 'C-08',
    batchNumber: 'RK-3104',
    expiryDate: '2027-02-20',
    stockBaseUnits: 84,
    reorderLevel: 50,
    unitBadge: 'Cap',
    unitConfig: {
      packUnit: 'Box',
      stripUnit: 'Strip',
      baseUnit: 'Cap',
      unitsPerStrip: 7,
      stripsPerBox: 2,
    },
    qty: 14,
    ratePaisa: toPaisa(42.0),
    discountPercent: 8,
    taxPercent: 0,
  },
  {
    id: 'row-4',
    code: '8964006680',
    medicineName: 'Calpol 120mg/5ml Syrup 60ml',
    rxType: 'OTC',
    saltFormula: 'Paracetamol 120mg/5ml Suspension',
    company: 'GSK Pakistan',
    rack: 'D-01',
    batchNumber: 'CP-5509',
    expiryDate: '2027-09-30',
    stockBaseUnits: 9,
    reorderLevel: 15,
    unitBadge: 'Bot',
    unitConfig: {
      packUnit: 'Carton',
      stripUnit: 'Pack',
      baseUnit: 'Bot',
      unitsPerStrip: 1,
      stripsPerBox: 12,
    },
    qty: 1,
    ratePaisa: toPaisa(145.0),
    discountPercent: 0,
    taxPercent: 18,
  },
  {
    id: 'row-5',
    code: '8964009914',
    medicineName: 'Arinac Forte 400/60mg',
    rxType: 'OTC',
    saltFormula: 'Ibuprofen 400mg + Pseudoephedrine 60mg',
    company: 'Abbott Laboratories',
    rack: 'A-11',
    batchNumber: 'AR-2026X',
    expiryDate: '2026-11-30',
    stockBaseUnits: 30,
    reorderLevel: 40,
    unitBadge: 'Tab',
    unitConfig: {
      packUnit: 'Box',
      stripUnit: 'Strip',
      baseUnit: 'Tab',
      unitsPerStrip: 10,
      stripsPerBox: 10,
    },
    qty: 0,
    ratePaisa: toPaisa(12.5),
    discountPercent: 0,
    taxPercent: 0,
    isBlocked: true,
  },
];

export interface InventorySampleMedicine {
  id: string;
  brandName: string;
  saltFormula: string;
  company: string;
  rxType: 'Rx' | 'OTC';
  rack: string;
  barcode: string;
  batchNumber: string;
  expiryDate: string;
  stockBaseUnits: number;
  reorderLevel: number;
  unitBadge: UnitBadgeType;
  unitConfig: UnitConfig;
  purchasePricePaisa: Paisa;
  retailPricePaisa: Paisa;
}

export const SAMPLE_INVENTORY: InventorySampleMedicine[] = SAMPLE_POS_ROWS.map((row) => ({
  id: row.id,
  brandName: row.medicineName,
  saltFormula: row.saltFormula,
  company: row.company,
  rxType: row.rxType,
  rack: row.rack,
  barcode: row.code,
  batchNumber: row.batchNumber,
  expiryDate: row.expiryDate,
  stockBaseUnits: row.stockBaseUnits,
  reorderLevel: row.reorderLevel,
  unitBadge: row.unitBadge,
  unitConfig: row.unitConfig,
  purchasePricePaisa: Math.round(row.ratePaisa * 0.82),
  retailPricePaisa: row.ratePaisa,
})).concat([
  {
    id: 'row-6',
    brandName: 'Surbex-Z Tablet',
    saltFormula: 'Multivitamin + Zinc + B-Complex',
    company: 'Abbott Laboratories',
    rxType: 'OTC',
    rack: 'B-09',
    barcode: '8964011022',
    batchNumber: 'SZ-8812',
    expiryDate: '2028-02-28',
    stockBaseUnits: 300,
    reorderLevel: 60,
    unitBadge: 'Tab',
    unitConfig: {
      packUnit: 'Box',
      stripUnit: 'Strip',
      baseUnit: 'Tab',
      unitsPerStrip: 15,
      stripsPerBox: 2,
    },
    purchasePricePaisa: toPaisa(19.5),
    retailPricePaisa: toPaisa(24.0),
  },
]);
