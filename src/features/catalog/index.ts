/**
 * Catalog feature module (Phase 2: Live generic salts & medicine master CRUD).
 */
export interface GenericSaltRecord {
  id: string;
  pharmacyId: string;
  name: string;
  strength?: string;
  therapeuticClass?: string;
}

export interface MedicineSummary {
  id: string;
  brandName: string;
  saltName: string;
  manufacturer: string;
  rackLocation: string;
  rxType: 'Rx' | 'OTC';
  barcode: string;
  packUnit: string;
  stripUnit: string;
  baseUnit: string;
  unitsPerStrip: number;
  stripsPerBox: number;
  totalBaseUnits: number;
  reorderLevel: number;
  taxRate: number;
}
