/**
 * DRAP Compliance helpers (Schedule B, D & G enforcement).
 */
export type DrugLicenseType = 'PHARMACY' | 'MEDICAL_STORE';

export function isScheduleGMedicine(scheduleType: string | null | undefined): boolean {
  if (!scheduleType) return false;
  const normalized = scheduleType.trim().toUpperCase();
  return (
    normalized === 'G' ||
    normalized === 'SCHEDULE G' ||
    normalized === 'SCHEDULE_G' ||
    normalized === 'SCH_G'
  );
}

/**
 * Enforces DRAP license rule: MEDICAL_STORE cannot dispense Schedule G drugs.
 */
export function canDispenseForLicense(
  licenseType: DrugLicenseType,
  scheduleType: string | null | undefined,
): { allowed: boolean; reason?: string } {
  if (licenseType === 'MEDICAL_STORE' && isScheduleGMedicine(scheduleType)) {
    return {
      allowed: false,
      reason:
        'DRAP Block: Schedule G medicines cannot be sold under a Medical Store license (requires Pharmacy license).',
    };
  }
  return { allowed: true };
}
