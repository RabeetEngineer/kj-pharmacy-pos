/**
 * Settings, Staff Management & Audit Log helpers (Phase 6).
 */
export type StaffRole = 'owner' | 'pharmacist' | 'cashier' | 'storekeeper';

export function isOwnerRole(role: string | null | undefined): boolean {
  return role === 'owner';
}

export function canManageStaff(actorRole: string | null | undefined): {
  allowed: boolean;
  reason?: string;
} {
  if (!isOwnerRole(actorRole)) {
    return {
      allowed: false,
      reason: 'Only the pharmacy Owner can manage staff accounts and roles.',
    };
  }
  return { allowed: true };
}

export interface PharmacySettingsRow {
  id: string;
  name: string;
  branch_name: string;
  license_number: string | null;
  drug_license_type: 'PHARMACY' | 'MEDICAL_STORE';
  phone: string | null;
  address: string | null;
  fbr_enabled: boolean;
  fbr_pos_id: string | null;
}

export interface StaffRow {
  id: string;
  auth_user_id: string;
  full_name: string;
  role: StaffRole;
  counter_code: string;
  is_active: boolean;
  created_at: string;
}

export interface AuditLogRow {
  id: string;
  action: string;
  entity_type: string;
  reason: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  staff_profiles: { full_name: string } | null;
}
