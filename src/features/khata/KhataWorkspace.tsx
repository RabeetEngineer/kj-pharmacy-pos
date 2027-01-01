'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  MessageCircle,
  Wallet,
  X,
} from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';
import { OfflineBanner } from '@/components/OfflineBanner';
import {
  cacheCustomersToDb,
  listPendingMutations,
  queuePendingMutation,
  replayPendingMutations,
} from '@/features/sync/mirror';
import { formatPaisa, toPaisa } from '@/lib/money';
import {
  buildWhatsAppReminderUrl,
  getAgingBucket,
  type CustomerLedgerRow,
  type CustomerRow,
} from './index';
import {
  fetchCustomerLedgerAction,
  recordCustomerPaymentAction,
  saveCustomerAction,
} from './actions';

export function KhataWorkspace({
  pharmacyName,
  branchName,
  userName,
  counterCode,
  referenceDate,
  customers,
}: {
  pharmacyName: string;
  branchName: string;
  userName: string;
  counterCode: string;
  referenceDate: string;
  customers: CustomerRow[];
}) {
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Add customer form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [creditLimit, setCreditLimit] = useState('10000');
  const [openingBalance, setOpeningBalance] = useState('0');

  // Payment modal
  const payDialogRef = useRef<HTMLDialogElement>(null);
  const [activeCustomer, setActiveCustomer] = useState<CustomerRow | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('CASH');
  const [payNote, setPayNote] = useState('');

  // Ledger statement modal
  const ledgerDialogRef = useRef<HTMLDialogElement>(null);
  const [ledgerEntries, setLedgerEntries] = useState<CustomerLedgerRow[]>([]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) || (c.phone ?? '').toLowerCase().includes(q),
    );
  }, [customers, search]);

  const totalReceivablePaisa = customers.reduce(
    (sum, c) => sum + toPaisa(c.current_balance),
    0,
  );

  const handleAddCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveCustomerAction({
        name,
        phone,
        address,
        creditLimit: Number(creditLimit) || 0,
        openingBalance: Number(openingBalance) || 0,
      });
      if (!res.ok) return setNotice({ type: 'error', text: res.error ?? 'Failed.' });
      setName('');
      setPhone('');
      setAddress('');
      setOpeningBalance('0');
      setNotice({ type: 'success', text: res.message ?? 'Customer added.' });
    });
  };

  const [pendingPayCount, setPendingPayCount] = useState(0);

  useEffect(() => {
    void cacheCustomersToDb(
      customers.map((c) => ({
        id: c.id,
        pharmacy_id: c.pharmacy_id,
        name: c.name,
        phone: c.phone,
        address: c.address,
        credit_limit: Number(c.credit_limit ?? 0),
        current_balance: Number(c.current_balance ?? 0),
        is_active: c.is_active,
      })),
    );
    void listPendingMutations().then((rows) => {
      setPendingPayCount(rows.filter((r) => r.kind === 'KHATA_PAYMENT' && r.status !== 'SYNCED').length);
    });

    const handleOnline = () => {
      void replayPendingMutations({
        onKhataPayment: async (payload) =>
          recordCustomerPaymentAction({
            customerId: String(payload.customerId ?? ''),
            amount: Number(payload.amount ?? 0),
            paymentMethod: String(payload.paymentMethod ?? 'CASH'),
            note: String(payload.note ?? ''),
          }),
        onDemandAdd: async () => ({ ok: true }),
      }).then(({ synced, failed, records }) => {
        setPendingPayCount(
          records.filter((r) => r.kind === 'KHATA_PAYMENT' && r.status !== 'SYNCED').length,
        );
        if (synced > 0) {
          setNotice({
            type: failed > 0 ? 'error' : 'success',
            text: `Auto-synced ${synced} offline Khata payment(s)${failed > 0 ? `, ${failed} failed` : ''}.`,
          });
        }
      });
    };

    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [customers]);

  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer) return;
    const amountNum = Number(payAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setNotice({ type: 'error', text: 'Enter a valid payment amount.' });
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const mutationId =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `khata-${Date.now()}`;
      void queuePendingMutation({
        clientMutationId: mutationId,
        kind: 'KHATA_PAYMENT',
        pharmacyId: activeCustomer.pharmacy_id,
        label: `Khata Payment: ${activeCustomer.name} (${amountNum})`,
        payload: {
          customerId: activeCustomer.id,
          amount: amountNum,
          paymentMethod: payMethod,
          note: payNote,
        },
      }).then(async () => {
        const rows = await listPendingMutations();
        setPendingPayCount(
          rows.filter((r) => r.kind === 'KHATA_PAYMENT' && r.status !== 'SYNCED').length,
        );
      });
      payDialogRef.current?.close();
      setPayAmount('');
      setPayNote('');
      setNotice({
        type: 'success',
        text: `Offline: Queued payment for ${activeCustomer.name}. Will auto-sync on reconnect.`,
      });
      return;
    }

    startTransition(async () => {
      const res = await recordCustomerPaymentAction({
        customerId: activeCustomer.id,
        amount: amountNum,
        paymentMethod: payMethod,
        note: payNote,
      });
      if (!res.ok) return setNotice({ type: 'error', text: res.error ?? 'Payment failed.' });
      payDialogRef.current?.close();
      setPayAmount('');
      setPayNote('');
      setNotice({ type: 'success', text: res.message ?? 'Payment recorded.' });
    });
  };

  const openLedger = (customer: CustomerRow) => {
    setActiveCustomer(customer);
    setLedgerEntries([]);
    ledgerDialogRef.current?.showModal();
    startTransition(async () => {
      const res = await fetchCustomerLedgerAction(customer.id);
      if (res.ok && res.entries) setLedgerEntries(res.entries);
    });
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#EEF4F6] text-[#14313A] text-sm">
      <AppHeader
        pharmacyName={pharmacyName}
        branchName={branchName}
        userName={userName}
        counterCode={counterCode}
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-3 px-4 py-4">
        <OfflineBanner />
        {pendingPayCount > 0 && (
          <div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-900">
            Pending Khata Payment(s): {pendingPayCount} — will auto-sync when back online.
          </div>
        )}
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

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Add Customer Form */}
          <section className="rounded-lg border border-[#D5E2E6] bg-white p-4 lg:col-span-4">
            <h2 className="text-sm font-bold text-[#0F2B33]">Add Khata Customer</h2>
            <p className="mt-0.5 text-[11px] text-[#527079]">
              Total Receivable:{' '}
              <strong className="tabular-nums text-[#095A66]">
                {formatPaisa(totalReceivablePaisa)}
              </strong>
            </p>
            <form onSubmit={handleAddCustomer} className="mt-3 space-y-2.5 text-xs">
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer Name *" className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5" />
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Mobile # (0300-1234567)" className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5" />
              <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Address (optional)" className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5" />
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5">
                  <span className="text-[10px] font-semibold uppercase text-[#527079]">Credit Limit</span>
                  <input type="number" min="0" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-right tabular-nums" />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] font-semibold uppercase text-[#527079]">Opening Udhaar</span>
                  <input type="number" min="0" value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} className="h-9 w-full rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2 text-right tabular-nums" />
                </label>
              </div>
              <button type="submit" disabled={isPending} className="h-9 w-full rounded-md bg-[#0D9488] font-bold text-white hover:bg-[#0F766E] disabled:opacity-60">
                Save Customer
              </button>
            </form>
          </section>

          {/* Customers Directory */}
          <section className="overflow-hidden rounded-lg border border-[#D5E2E6] bg-white lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EEF1] px-3.5 py-2.5">
              <span className="text-xs font-bold text-[#0F2B33]">Customer Directory ({filtered.length})</span>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer or phone..."
                className="h-8 w-56 rounded border border-[#CBD9DE] bg-[#F8FBFC] px-2.5 text-xs"
              />
            </div>
            <div tabIndex={0} role="region" aria-label="Khata customers" className="overflow-auto">
              <table className="w-full min-w-[700px] border-separate border-spacing-0 text-left text-xs">
                <thead className="bg-[#F3F8F9] text-[10px] font-bold uppercase text-[#3F5D66]">
                  <tr>
                    <th className="border-b px-3 py-2">Customer</th>
                    <th className="border-b px-3 py-2">Phone</th>
                    <th className="border-b px-3 py-2 text-center">Aging</th>
                    <th className="border-b px-3 py-2 text-right">Limit</th>
                    <th className="border-b px-3 py-2 text-right">Balance Due</th>
                    <th className="border-b px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-[#527079]">No khata customers yet.</td></tr>
                  ) : (
                    filtered.map((c) => {
                      const balPaisa = toPaisa(c.current_balance);
                      const aging = getAgingBucket(c.created_at, referenceDate);
                      const waUrl = c.phone
                        ? buildWhatsAppReminderUrl({
                            phone: c.phone,
                            customerName: c.name,
                            pharmacyName,
                            balancePaisa: balPaisa,
                          })
                        : null;

                      return (
                        <tr key={c.id} className="hover:bg-[#F6FAFB]">
                          <td className="border-b px-3 py-2 font-semibold">{c.name}</td>
                          <td className="border-b px-3 py-2 tabular-nums text-[#527079]">{c.phone || '—'}</td>
                          <td className="border-b px-3 py-2 text-center">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                aging === '60+'
                                  ? 'border-red-300 bg-red-50 text-red-700'
                                  : aging === '31-60'
                                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {aging}d
                            </span>
                          </td>
                          <td className="border-b px-3 py-2 text-right tabular-nums text-[#527079]">
                            {formatPaisa(toPaisa(c.credit_limit), false)}
                          </td>
                          <td className="border-b px-3 py-2 text-right font-bold tabular-nums text-[#0F2B33]">
                            {formatPaisa(balPaisa)}
                          </td>
                          <td className="border-b px-3 py-2 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={balPaisa <= 0}
                                onClick={() => {
                                  setActiveCustomer(c);
                                  setPayAmount(String(c.current_balance));
                                  payDialogRef.current?.showModal();
                                }}
                                className="inline-flex items-center gap-1 rounded bg-[#0D9488] px-2 py-1 text-[10px] font-semibold text-white disabled:opacity-40"
                              >
                                <Wallet className="h-3 w-3" /> Receive
                              </button>
                              <button
                                type="button"
                                onClick={() => openLedger(c)}
                                className="inline-flex items-center gap-1 rounded border border-[#CBD9DE] bg-white px-2 py-1 text-[10px] font-semibold"
                              >
                                <BookOpen className="h-3 w-3" /> Ledger
                              </button>
                              {waUrl && balPaisa > 0 && (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100"
                                >
                                  <MessageCircle className="h-3 w-3" /> WA
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>

      {/* Receive Payment Modal */}
      <dialog ref={payDialogRef} className="m-auto w-full max-w-md rounded-xl border border-[#D5E2E6] bg-white p-0 shadow-xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-4 py-3 text-white">
          <span className="text-sm font-bold">Receive Payment — {activeCustomer?.name ?? ''}</span>
          <form method="dialog">
            <button type="submit" aria-label="Close"><X className="h-4 w-4" /></button>
          </form>
        </div>
        <form onSubmit={handleRecordPayment} className="space-y-3 p-4 text-xs">
          <div className="text-[#527079]">
            Current Balance:{' '}
            <strong>{activeCustomer ? formatPaisa(toPaisa(activeCustomer.current_balance)) : '—'}</strong>
          </div>
          <input required type="number" min="0.01" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder="Amount (PKR)" className="h-9 w-full rounded border border-[#CBD9DE] px-2.5 text-right font-bold tabular-nums" />
          <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="h-9 w-full rounded border border-[#CBD9DE] px-2">
            <option value="CASH">Cash</option>
            <option value="BANK_TRANSFER">Bank Transfer</option>
            <option value="EASYPAISA">Easypaisa</option>
            <option value="JAZZCASH">JazzCash</option>
          </select>
          <input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="Optional note / receipt ref..." className="h-9 w-full rounded border border-[#CBD9DE] px-2.5" />
          <button type="submit" disabled={isPending} className="h-9 w-full rounded-md bg-[#0D9488] font-bold text-white hover:bg-[#0F766E]">
            Confirm Payment
          </button>
        </form>
      </dialog>

      {/* Customer Ledger Statement Dialog */}
      <dialog ref={ledgerDialogRef} className="m-auto w-full max-w-2xl rounded-xl border border-[#D5E2E6] bg-white p-0 shadow-xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-4 py-3 text-white">
          <span className="text-sm font-bold">Ledger Statement — {activeCustomer?.name ?? ''}</span>
          <form method="dialog">
            <button type="submit" aria-label="Close"><X className="h-4 w-4" /></button>
          </form>
        </div>
        <div className="max-h-96 overflow-auto p-3 text-xs">
          {ledgerEntries.length === 0 ? (
            <p className="py-6 text-center text-[#527079]">No ledger entries yet.</p>
          ) : (
            <table className="w-full text-left">
              <thead>
                <tr className="text-[10px] uppercase text-[#527079]">
                  <th className="border-b px-2 py-1.5">Date</th>
                  <th className="border-b px-2 py-1.5">Type / Note</th>
                  <th className="border-b px-2 py-1.5 text-right">Debit</th>
                  <th className="border-b px-2 py-1.5 text-right">Credit</th>
                  <th className="border-b px-2 py-1.5 text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {ledgerEntries.map((entry) => (
                  <tr key={entry.id} className="border-b border-[#EEF4F6]">
                    <td className="px-2 py-1.5 text-[11px]">{entry.created_at.slice(0, 10)}</td>
                    <td className="px-2 py-1.5">
                      <div className="font-semibold">{entry.entry_type}</div>
                      {entry.note && <div className="text-[10px] text-[#527079]">{entry.note}</div>}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-amber-700">
                      {toPaisa(entry.debit_amount) > 0 ? formatPaisa(toPaisa(entry.debit_amount), false) : '—'}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-emerald-700">
                      {toPaisa(entry.credit_amount) > 0 ? formatPaisa(toPaisa(entry.credit_amount), false) : '—'}
                    </td>
                    <td className="px-2 py-1.5 text-right font-bold tabular-nums">
                      {formatPaisa(toPaisa(entry.balance_after), false)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </dialog>
    </div>
  );
}
