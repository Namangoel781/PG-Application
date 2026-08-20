"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Misc";
import { formatMoney } from "@/lib/format";
import type { PaymentReceiptData } from "@/lib/types";

interface ReceiptModalProps {
  open: boolean;
  onClose: () => void;
  token: string;
  paymentId: string | null;
}

export function ReceiptModal({ open, onClose, token, paymentId }: ReceiptModalProps) {
  const { data: receipt, isLoading } = useQuery<PaymentReceiptData>({
    queryKey: ["payment-receipt", token, paymentId],
    queryFn: () => api<PaymentReceiptData>(`/portal/${token}/pay/receipt/${paymentId}`),
    enabled: open && !!paymentId,
  });

  const handlePrint = () => {
    window.print();
  };

  return (
    <Modal open={open} onClose={onClose} title="Payment Receipt">
      {isLoading || !receipt ? (
        <div className="space-y-4 py-4">
          <Skeleton className="h-10 w-3/4" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : (
        <div className="space-y-5 text-ink">
          {/* Printable Container */}
          <div id="printable-receipt" className="border border-line rounded-xl p-5 bg-white shadow-sm space-y-5">
            {/* Header / Org Branding */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-line pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-lg bg-accent text-white font-bold flex items-center justify-center text-sm shadow-sm">
                    {receipt.org_name.charAt(0)}
                  </div>
                  <h3 className="font-extrabold text-base text-ink">{receipt.org_name}</h3>
                </div>
                {receipt.org_address && (
                  <p className="text-xs text-ink-3 mt-1 max-w-xs">{receipt.org_address}</p>
                )}
                {receipt.org_gstin && (
                  <p className="text-[11px] font-mono text-ink-2 mt-0.5">GSTIN: {receipt.org_gstin}</p>
                )}
              </div>

              <div className="text-left sm:text-right">
                <span className="inline-block px-2.5 py-1 rounded-full text-[11px] font-extrabold tracking-wide uppercase bg-good-bg/15 text-good-text border border-good-text/20">
                  ✓ Verified Payment
                </span>
                <div className="font-mono text-xs text-ink-2 mt-1.5 font-bold">
                  {receipt.receipt_number}
                </div>
              </div>
            </div>

            {/* Resident & Tenancy Details */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-bg/50 p-3.5 rounded-lg text-xs">
              <div>
                <span className="caps-label text-[10px] text-ink-3">Resident</span>
                <div className="font-bold text-ink mt-0.5">{receipt.tenant_name}</div>
                <div className="text-[10px] text-ink-3">{receipt.tenant_phone}</div>
              </div>
              <div>
                <span className="caps-label text-[10px] text-ink-3">Property & Room</span>
                <div className="font-bold text-ink mt-0.5">{receipt.property_name}</div>
                <div className="text-[10px] text-ink-3">Room {receipt.room_number} (Bed {receipt.bed_label})</div>
              </div>
              <div>
                <span className="caps-label text-[10px] text-ink-3">Billing Month</span>
                <div className="font-bold font-mono text-ink mt-0.5">{receipt.period_month}</div>
                <div className="text-[10px] text-ink-3">Inv: {receipt.invoice_number}</div>
              </div>
              <div>
                <span className="caps-label text-[10px] text-ink-3">Payment Date</span>
                <div className="font-bold text-ink mt-0.5">{new Date(receipt.paid_on).toLocaleDateString("en-IN")}</div>
                <div className="text-[10px] text-ink-3 uppercase">{receipt.mode} Transfer</div>
              </div>
            </div>

            {/* Line Items Breakdown */}
            <div className="space-y-2">
              <div className="caps-label text-ink-3 border-b border-line pb-1">Bill Breakdown</div>
              <div className="divide-y divide-line text-xs">
                {receipt.line_items?.map((item, idx) => (
                  <div key={idx} className="py-2 flex justify-between items-center">
                    <div>
                      <div className="font-medium text-ink">{item.label}</div>
                      {item.note && <div className="text-[10px] text-ink-3">{item.note}</div>}
                    </div>
                    <div className="font-mono font-semibold text-ink">{formatMoney(item.amount_paise)}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Total Section */}
            <div className="border-t-2 border-line pt-3 flex justify-between items-center">
              <div>
                <div className="text-xs font-bold text-ink">Total Amount Received</div>
                {receipt.utr && (
                  <div className="text-[11px] font-mono text-ink-3 mt-0.5">
                    Gateway Ref / UTR: <strong className="text-ink-2">{receipt.utr}</strong>
                  </div>
                )}
              </div>
              <div className="text-right">
                <div className="text-lg font-extrabold font-mono text-good-text">
                  {formatMoney(receipt.amount_paise)}
                </div>
              </div>
            </div>

            {/* Footer stamp */}
            <div className="pt-2 flex justify-between items-center text-[10px] text-ink-3 border-t border-dashed border-line">
              <span>This is a computer-generated official receipt.</span>
              <span className="font-mono">ID: {receipt.payment_id.slice(0, 12)}...</span>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
            <Button variant="primary" onClick={handlePrint} className="flex items-center gap-1.5">
              <span>🖨</span> Print Receipt
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
