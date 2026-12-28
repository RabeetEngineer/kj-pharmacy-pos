import { describe, expect, it } from 'vitest';
import { canManageStaff, isOwnerRole } from './index';

describe('owner-only role guard helper', () => {
  it('allows owner to manage staff and blocks non-owner roles', () => {
    expect(isOwnerRole('owner')).toBe(true);
    expect(canManageStaff('owner')).toEqual({ allowed: true });

    expect(isOwnerRole('cashier')).toBe(false);
    expect(canManageStaff('cashier').allowed).toBe(false);
    expect(canManageStaff('pharmacist').allowed).toBe(false);
    expect(canManageStaff('storekeeper').allowed).toBe(false);
  });
});
