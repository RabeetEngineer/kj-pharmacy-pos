'use client';

import { useMemo, useState, useTransition } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Settings,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import type { AuditLogRow, PharmacySettingsRow, StaffRole, StaffRow } from './index';
import {
  createStaffMemberAction,
  updatePharmacySettingsAction,
  updateStaffMemberAction,
} from './actions';

type TabKey = 'store' | 'staff' | 'audit';

export function SettingsWorkspace({
  pharmacy,
  currentUserRole,
  userName,
  counterCode,
  staffList,
  auditLogs,
}: {
  pharmacy: PharmacySettingsRow;
  currentUserRole: StaffRole;
  userName: string;
  counterCode: string;
  staffList: StaffRow[];
  auditLogs: AuditLogRow[];
}) {
  const isOwner = currentUserRole === 'owner';
  const [tab, setTab] = useState<TabKey>('store');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Store settings state
  const [name, setName] = useState(pharmacy.name);
  const [branchName, setBranchName] = useState(pharmacy.branch_name);
  const [licenseNumber, setLicenseNumber] = useState(pharmacy.license_number ?? '');
  const [drugLicenseType, setDrugLicenseType] = useState<'PHARMACY' | 'MEDICAL_STORE'>(
    pharmacy.drug_license_type,
  );
  const [phone, setPhone] = useState(pharmacy.phone ?? '');
  const [address, setAddress] = useState(pharmacy.address ?? '');
  const [fbrEnabled, setFbrEnabled] = useState(pharmacy.fbr_enabled);
  const [fbrPosId, setFbrPosId] = useState(pharmacy.fbr_pos_id ?? '');

  // Invite staff state
  const [staffFullName, setStaffFullName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<'pharmacist' | 'cashier' | 'storekeeper'>('cashier');
  const [staffCounter, setStaffCounter] = useState('C2');

  // Audit filter
  const [auditFilter, setAuditFilter] = useState('ALL');

  const uniqueActions = useMemo(
    () => Array.from(new Set(auditLogs.map((a) => a.action))).sort(),
    [auditLogs],
  );

  const filteredLogs = useMemo(() => {
    if (auditFilter === 'ALL') return auditLogs;
    return auditLogs.filter((l) => l.action === auditFilter);
  }, [auditLogs, auditFilter]);

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await updatePharmacySettingsAction({
        name,
        branchName,
        licenseNumber,
        drugLicenseType,
        phone,
        address,
        fbrEnabled,
        fbrPosId,
      });
      setNotice({
        type: res.ok ? 'success' : 'error',
        text: res.ok ? (res.message ?? 'Saved.') : (res.error ?? 'Failed.'),
      });
    });
  };

  const handleCreateStaff = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await createStaffMemberAction({
        fullName: staffFullName,
        email: staffEmail,
        password: staffPassword,
        role: staffRole,
        counterCode: staffCounter,
      });
      if (res.ok) {
        setStaffFullName('');
        setStaffEmail('');
        setStaffPassword('');
      }
      setNotice({
        type: res.ok ? 'success' : 'error',
        text: res.ok ? (res.message ?? 'Staff created.') : (res.error ?? 'Failed.'),
      });
    });
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#EEF4F6] text-[#14313A]">
      <AppHeader
        pharmacyName={pharmacy.name}
        branchName={pharmacy.branch_name}
        userName={userName}
        counterCode={counterCode}
        subtitle={`Settings, Staff Roles & Audit Logs · ${currentUserRole}`}
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-3 px-4 py-4">
        {notice && (
          <div
            role={notice.type === 'error' ? 'alert' : 'status'}
            className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium ${
              notice.type === 'error'
                ? 'border-red-300 bg-red-50 text-red-700'
                : 'border-emerald-300 bg-emerald-50 text-emerald-800'
            }`}
          >
            <span className="flex items-center gap-1.5">
              {notice.type === 'error' ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
              {notice.text}
            </span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="inline-flex w-fit rounded-lg border border-[#CBD9DE] bg-white p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('store')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
              tab === 'store' ? 'bg-[#0E7C86] text-white' : 'hover:bg-[#EEF4F6]'
            }`}
          >
            <Settings className="h-3.5 w-3.5" /> Store Settings
          </button>
          <button
            type="button"
            onClick={() => setTab('staff')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
              tab === 'staff' ? 'bg-[#0E7C86] text-white' : 'hover:bg-[#EEF4F6]'
            }`}
          >
            <Users className="h-3.5 w-3.5" /> Staff Team ({staffList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
              tab === 'audit' ? 'bg-[#0E7C86] text-white' : 'hover:bg-[#EEF4F6]'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" /> Audit Logs ({auditLogs.length})
          </button>
        </div>

        {/* TAB 1: STORE SETTINGS */}
        {tab === 'store' && (
          <form onSubmit={handleSaveSettings} className="max-w-2xl space-y-4 rounded-lg border border-[#D5E2E6] bg-white p-5 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 sm:col-span-2">
                <span className="text-[10px] font-semibold uppercase text-[#527079]">Pharmacy Name</span>
                <input disabled={!isOwner} value={name} onChange={(e) => setName(e.target.value)} className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 disabled:opacity-60" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase text-[#527079]">Branch Name</span>
                <input disabled={!isOwner} value={branchName} onChange={(e) => setBranchName(e.target.value)} className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 disabled:opacity-60" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase text-[#527079]">Drug License #</span>
                <input disabled={!isOwner} value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 font-mono disabled:opacity-60" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase text-[#527079]">DRAP License Type</span>
                <select disabled={!isOwner} value={drugLicenseType} onChange={(e) => setDrugLicenseType(e.target.value as 'PHARMACY' | 'MEDICAL_STORE')} className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 disabled:opacity-60">
                  <option value="PHARMACY">PHARMACY (Schedule G Allowed)</option>
                  <option value="MEDICAL_STORE">MEDICAL_STORE (Schedule G Blocked)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase text-[#527079]">Phone</span>
                <input disabled={!isOwner} value={phone} onChange={(e) => setPhone(e.target.value)} className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 disabled:opacity-60" />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-[10px] font-semibold uppercase text-[#527079]">Address</span>
                <input disabled={!isOwner} value={address} onChange={(e) => setAddress(e.target.value)} className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 disabled:opacity-60" />
              </label>
              <label className="flex items-center gap-2 rounded border border-[#E6EEF1] bg-[#F8FBFC] px-3 py-2 sm:col-span-2">
                <input type="checkbox" disabled={!isOwner} checked={fbrEnabled} onChange={(e) => setFbrEnabled(e.target.checked)} className="accent-[#0E7C86]" />
                <span className="font-semibold">Enable FBR Tier-1 Digital Invoicing Hook</span>
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-[10px] font-semibold uppercase text-[#527079]">FBR POS ID</span>
                <input disabled={!isOwner || !fbrEnabled} value={fbrPosId} onChange={(e) => setFbrPosId(e.target.value)} placeholder="Ready for PRAL / integrator POS ID" className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 font-mono disabled:opacity-50" />
              </label>
            </div>
            {isOwner && (
              <button type="submit" disabled={isPending} className="h-9 rounded-md bg-[#0D9488] px-5 font-bold text-white hover:bg-[#0F766E] disabled:opacity-60">
                Save Store Settings
              </button>
            )}
          </form>
        )}

        {/* TAB 2: STAFF TEAM */}
        {tab === 'staff' && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            {isOwner && (
              <form onSubmit={handleCreateStaff} className="space-y-2.5 rounded-lg border border-[#D5E2E6] bg-white p-4 text-xs lg:col-span-4">
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#0F2B33]">
                  <UserPlus className="h-4 w-4 text-[#0E7C86]" /> Add Staff Member
                </h2>
                <input required value={staffFullName} onChange={(e) => setStaffFullName(e.target.value)} placeholder="Full Name *" className="h-9 w-full rounded border border-[#CBD9DE] px-2.5" />
                <input required type="email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} placeholder="Email *" className="h-9 w-full rounded border border-[#CBD9DE] px-2.5" />
                <input required type="password" minLength={6} value={staffPassword} onChange={(e) => setStaffPassword(e.target.value)} placeholder="Initial Password (6+ chars) *" className="h-9 w-full rounded border border-[#CBD9DE] px-2.5" />
                <div className="grid grid-cols-2 gap-2">
                  <select value={staffRole} onChange={(e) => setStaffRole(e.target.value as 'pharmacist' | 'cashier' | 'storekeeper')} className="h-9 rounded border border-[#CBD9DE] px-2">
                    <option value="cashier">Cashier</option>
                    <option value="pharmacist">Pharmacist</option>
                    <option value="storekeeper">Storekeeper</option>
                  </select>
                  <input value={staffCounter} onChange={(e) => setStaffCounter(e.target.value)} placeholder="Counter (C2)" className="h-9 rounded border border-[#CBD9DE] px-2 font-mono uppercase" />
                </div>
                <button type="submit" disabled={isPending} className="h-9 w-full rounded-md bg-[#0D9488] font-bold text-white hover:bg-[#0F766E]">
                  Create Staff Account
                </button>
              </form>
            )}

            <section className={`overflow-hidden rounded-lg border border-[#D5E2E6] bg-white ${isOwner ? 'lg:col-span-8' : 'lg:col-span-12'}`}>
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F3F8F9] text-[10px] font-bold uppercase text-[#3F5D66]">
                  <tr>
                    <th className="border-b px-3 py-2">Name</th>
                    <th className="border-b px-3 py-2">Role</th>
                    <th className="border-b px-3 py-2">Counter</th>
                    <th className="border-b px-3 py-2">Status</th>
                    {isOwner && <th className="border-b px-3 py-2 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {staffList.map((member) => (
                    <tr key={member.id} className="border-b border-[#EEF4F6]">
                      <td className="px-3 py-2 font-semibold">{member.full_name}</td>
                      <td className="px-3 py-2">
                        {isOwner && member.role !== 'owner' ? (
                          <select
                            value={member.role}
                            onChange={(e) =>
                              startTransition(async () => {
                                const res = await updateStaffMemberAction({
                                  staffId: member.id,
                                  role: e.target.value as StaffRole,
                                });
                                setNotice({ type: res.ok ? 'success' : 'error', text: res.ok ? 'Role updated.' : (res.error ?? 'Failed.') });
                              })
                            }
                            className="rounded border border-[#CBD9DE] px-1.5 py-0.5 text-[11px]"
                          >
                            <option value="pharmacist">pharmacist</option>
                            <option value="cashier">cashier</option>
                            <option value="storekeeper">storekeeper</option>
                          </select>
                        ) : (
                          <span className="rounded bg-[#E2F4F6] px-2 py-0.5 text-[11px] font-semibold text-[#095A66]">
                            {member.role}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono">{member.counter_code}</td>
                      <td className="px-3 py-2">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${member.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                          {member.is_active ? 'Active' : 'Suspended'}
                        </span>
                      </td>
                      {isOwner && (
                        <td className="px-3 py-2 text-right">
                          {member.role !== 'owner' && (
                            <button
                              type="button"
                              onClick={() =>
                                startTransition(async () => {
                                  const res = await updateStaffMemberAction({
                                    staffId: member.id,
                                    isActive: !member.is_active,
                                  });
                                  setNotice({ type: res.ok ? 'success' : 'error', text: res.ok ? 'Status updated.' : (res.error ?? 'Failed.') });
                                })
                              }
                              className="rounded border border-[#CBD9DE] px-2 py-0.5 text-[11px] font-semibold hover:bg-[#EEF4F6]"
                            >
                              {member.is_active ? 'Suspend' : 'Reactivate'}
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {/* TAB 3: AUDIT LOGS */}
        {tab === 'audit' && (
          <section className="overflow-hidden rounded-lg border border-[#D5E2E6] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EEF1] px-3 py-2 text-xs">
              <span className="font-bold">Sensitive Action Audit Trail (Read-Only)</span>
              <select
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                className="h-8 rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2"
              >
                <option value="ALL">All Actions</option>
                {uniqueActions.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>
            <div tabIndex={0} role="region" aria-label="Audit logs" className="overflow-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="bg-[#F3F8F9] text-[10px] font-bold uppercase text-[#3F5D66]">
                  <tr>
                    <th className="border-b px-3 py-2">Timestamp</th>
                    <th className="border-b px-3 py-2">Action</th>
                    <th className="border-b px-3 py-2">Entity</th>
                    <th className="border-b px-3 py-2">Actor</th>
                    <th className="border-b px-3 py-2">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.map((log) => (
                    <tr key={log.id} className="border-b border-[#EEF4F6]">
                      <td className="px-3 py-2 font-mono text-[11px]">{log.created_at.slice(0, 16).replace('T', ' ')}</td>
                      <td className="px-3 py-2">
                        <span className="rounded bg-[#F3F8F9] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#095A66]">
                          {log.action}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[#527079]">{log.entity_type}</td>
                      <td className="px-3 py-2">{log.staff_profiles?.full_name ?? 'System'}</td>
                      <td className="px-3 py-2 text-[#527079]">{log.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
