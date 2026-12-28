import { describe, expect, it } from 'vitest';
import { canDispenseForLicense, isScheduleGMedicine } from './index';

describe('DRAP Schedule G license enforcement', () => {
  it('blocks Schedule G sales under MEDICAL_STORE license', () => {
    expect(isScheduleGMedicine('Schedule G')).toBe(true);
    expect(isScheduleGMedicine('SCHEDULE_G')).toBe(true);
    expect(isScheduleGMedicine('STANDARD')).toBe(false);

    const medStoreCheck = canDispenseForLicense('MEDICAL_STORE', 'Schedule G');
    expect(medStoreCheck.allowed).toBe(false);
    expect(medStoreCheck.reason).toContain('Schedule G');
  });

  it('allows Schedule G sales under PHARMACY license', () => {
    expect(canDispenseForLicense('PHARMACY', 'Schedule G')).toEqual({ allowed: true });
    expect(canDispenseForLicense('MEDICAL_STORE', 'STANDARD')).toEqual({ allowed: true });
  });
});
