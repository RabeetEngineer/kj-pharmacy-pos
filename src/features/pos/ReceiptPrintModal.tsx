'use client';

import { Printer, X } from 'lucide-react';
import { formatPaisa } from '@/lib/money';

export interface ReceiptData {
  pharmacyName: string;
  branchName: string;
  licenseNumber: string | null;
  phone: string | null;
  address: string | null;
  invoiceNumber: string;
  billType: 'SALE' | 'RETURN';
  paymentMode: string;
  cashierName: string;
  customerName: string;
  prescriberName: string | null;
  createdAt: string;
  grossPaisa: number;
  discountPaisa: number;
  taxPaisa: number;
  netPayablePaisa: number;
  cashReceivedPaisa: number;
  changeAmountPaisa: number;
  items: Array<{
    medicineName: string;
    batchNumber: string;
    expiryDate: string;
    unitLabel: string;
    qty: number;
    ratePaisa: number;
    discountPercent: number;
    lineTotalPaisa: number;
  }>;
}

export function ReceiptPrintModal({
  receipt,
  onClose,
}: {
  receipt: ReceiptData | null;
  onClose: () => void;
}) {
  if (!receipt) return null;

  const formattedDate = new Date(receipt.createdAt).toLocaleString('en-PK', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2B33]/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="80mm thermal receipt preview"
    >
      <div className="flex max-h-[90vh] w-full max-w-sm flex-col overflow-hidden rounded-xl border border-[#D5E2E6] bg-white shadow-2xl">
        <div className="no-print flex items-center justify-between bg-gradient-to-r from-[#095A66] to-[#0E7C86] px-4 py-2.5 text-white">
          <div className="text-sm font-bold">
            Receipt · {receipt.invoiceNumber}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="rounded p-1 text-teal-100 hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-auto p-4">
          {/* 80mm Thermal Printable Area */}
          <div
            id="thermal-receipt-root"
            className="mx-auto w-[76mm] font-mono text-[11px] leading-snug text-black"
          >
            <div className="border-b border-dashed border-black pb-2 text-center">
              <div className="text-sm font-bold uppercase tracking-wide">
                {receipt.pharmacyName}
              </div>
              <div>{receipt.branchName}</div>
              {receipt.licenseNumber && <div>Lic #: {receipt.licenseNumber}</div>}
              {receipt.address && <div>{receipt.address}</div>}
              {receipt.phone && <div>Tel: {receipt.phone}</div>}
            </div>

            <div className="border-b border-dashed border-black py-1.5 text-[10px]">
              <div className="flex justify-between">
                <span>Inv: <strong>{receipt.invoiceNumber}</strong></span>
                <span>{receipt.billType} · {receipt.paymentMode}</span>
              </div>
              <div className="flex justify-between">
                <span>Date: {formattedDate}</span>
              </div>
              <div className="flex justify-between">
                <span>Cashier: {receipt.cashierName}</span>
                <span>Pt: {receipt.customerName}</span>
              </div>
              {receipt.prescriberName && <div>Doctor: {receipt.prescriberName}</div>}
            </div>

            <table className="w-full border-b border-dashed border-black py-1 text-[10px]">
              <thead>
                <tr className="border-b border-black text-left">
                  <th className="py-1">Item / Batch</th>
                  <th className="py-1 text-right">Qty</th>
                  <th className="py-1 text-right">Rate</th>
                  <th className="py-1 text-right">Amt</th>
                </tr>
              </thead>
              <tbody>
                {receipt.items.map((item, idx) => (
                  <tr key={`${item.medicineName}-${item.batchNumber}-${idx}`} className="align-top">
                    <td className="py-1 pr-1">
                      <div className="font-bold">{item.medicineName}</div>
                      <div className="text-[9px]">
                        B:{item.batchNumber} {item.expiryDate ? `Exp:${item.expiryDate.slice(0, 7)}` : ''}
                        {item.discountPercent > 0 ? ` D:${item.discountPercent}%` : ''}
                      </div>
                    </td>
                    <td className="py-1 text-right tabular-nums">
                      {item.qty} {item.unitLabel}
                    </td>
                    <td className="py-1 text-right tabular-nums">
                      {formatPaisa(item.ratePaisa, false)}
                    </td>
                    <td className="py-1 text-right font-bold tabular-nums">
                      {formatPaisa(item.lineTotalPaisa, false)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="space-y-0.5 border-b border-dashed border-black py-1.5 text-[11px]">
              <div className="flex justify-between">
                <span>Subtotal (Gross)</span>
                <span className="tabular-nums">{formatPaisa(receipt.grossPaisa, false)}</span>
              </div>
              <div className="flex justify-between">
                <span>Discount</span>
                <span className="tabular-nums">-{formatPaisa(receipt.discountPaisa, false)}</span>
              </div>
              <div className="flex justify-between">
                <span>GST / Tax</span>
                <span className="tabular-nums">{formatPaisa(receipt.taxPaisa, false)}</span>
              </div>
              <div className="flex justify-between border-t border-black pt-1 text-xs font-extrabold">
                <span>NET PAYABLE</span>
                <span className="tabular-nums">{formatPaisa(receipt.netPayablePaisa)}</span>
              </div>
              <div className="flex justify-between pt-0.5">
                <span>Cash Received</span>
                <span className="tabular-nums">{formatPaisa(receipt.cashReceivedPaisa, false)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Change</span>
                <span className="tabular-nums">{formatPaisa(receipt.changeAmountPaisa, false)}</span>
              </div>
            </div>

            <div className="pt-2 text-center text-[10px]">
              <div className="font-semibold">Get Well Soon · Thank You!</div>
              <div>Medicines sold are returnable within 3 days with bill.</div>
              <div className="mt-1 text-[9px] text-neutral-600">Powered by KJ Pharmacy POS</div>
            </div>
          </div>
        </div>

        <div className="no-print flex items-center justify-end gap-2 border-t border-[#E6EEF1] bg-[#F3F8F9] px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#CBD9DE] bg-white px-3 py-1.5 text-xs font-semibold text-[#14313A] hover:bg-[#EEF4F6]"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0D9488] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#0F766E]"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Print 80mm Receipt
          </button>
        </div>
      </div>
    </div>
  );
}
