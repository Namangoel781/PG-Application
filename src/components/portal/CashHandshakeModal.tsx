"use client";

import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { formatMoney } from "@/lib/format";
import { CheckCircle2, Clock, Smartphone, RefreshCw, Copy, Check } from "lucide-react";
import { api } from "@/lib/api";

interface InvoiceItem {
  id: string;
  number: string;
  period_month: string;
  amount_paise: number;
}

interface Props {
  open: boolean;
  onClose: () => void;
  token: string;
  invoice: InvoiceItem | null;
  onPaymentSuccess?: () => void;
}

export function CashHandshakeModal({
  open,
  onClose,
  token,
  invoice,
  onPaymentSuccess,
}: Props) {
  const qc = useQueryClient();
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copied, setCopied] = useState<boolean>(false);
  const [timeLeft, setTimeLeft] = useState<number>(600); // 10 minutes in seconds

  // Mutation to generate or renew Cash Handshake
  const generateMutation = useMutation({
    mutationFn: async (invoiceId: string) => {
      return api<{
        id: string;
        invoice_id: string;
        amount_paise: number;
        handshake_code: string;
        qr_token: string;
        status: string;
        expires_at: string;
      }>(`/portal/${token}/cash-handshake`, {
        method: "POST",
        body: { invoice_id: invoiceId },
      });
    },
    onSuccess: async (data) => {
      // Generate QR Code image data url
      try {
        const url = await QRCode.toDataURL(data.qr_token, {
          width: 256,
          margin: 2,
          color: {
            dark: "#0F172A",
            light: "#FFFFFF",
          },
        });
        setQrDataUrl(url);
      } catch (err) {
        console.error("QR Code generation error:", err);
      }
    },
  });

  // Query to poll active handshake status every 2 seconds
  const { data: activeHs } = useQuery({
    queryKey: ["cash-handshake-status", token, invoice?.id],
    queryFn: () =>
      api<{
        id?: string;
        status?: string;
        handshake_code?: string;
        qr_token?: string;
        expires_at?: string;
      }>(`/portal/${token}/cash-handshake?invoice_id=${invoice?.id}`),
    enabled: open && Boolean(invoice?.id) && generateMutation.isSuccess,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (data?.status === "verified") return false;
      return 2500;
    },
  });

  // Trigger generation when modal opens
  useEffect(() => {
    if (open && invoice?.id) {
      generateMutation.mutate(invoice.id);
      setTimeLeft(600);
    } else {
      setQrDataUrl("");
    }
  }, [open, invoice?.id]);

  // Countdown timer
  useEffect(() => {
    if (!open) return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [open]);

  // Handle successful verification from manager
  const isVerified = activeHs?.status === "verified";

  useEffect(() => {
    if (isVerified) {
      qc.invalidateQueries({ queryKey: ["portal-invoices", token] });
      qc.invalidateQueries({ queryKey: ["portal-payments", token] });
      qc.invalidateQueries({ queryKey: ["portal-me", token] });
      if (onPaymentSuccess) {
        onPaymentSuccess();
      }
    }
  }, [isVerified, token, qc, onPaymentSuccess]);

  const handleCopyCode = () => {
    if (generateMutation.data?.handshake_code) {
      navigator.clipboard.writeText(generateMutation.data.handshake_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const formattedTime = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isVerified ? "Cash Payment Verified!" : "Pay via Cash Handshake"}
    >
      {invoice && (
        <div className="space-y-4 text-center">
          {isVerified ? (
            /* Success State */
            <div className="py-6 space-y-3 animate-fade-in">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 ring-8 ring-emerald-50">
                <CheckCircle2 className="h-10 w-10" />
              </div>
              <h3 className="text-base font-extrabold text-ink">Payment Acknowledged &amp; Verified</h3>
              <p className="text-xs text-ink-2 max-w-xs mx-auto">
                Manager has verified physical cash receipt of{" "}
                <strong className="text-ink font-mono">{formatMoney(invoice.amount_paise)}</strong>. Your official GST tax receipt has been generated.
              </p>
              <div className="pt-3">
                <Button variant="primary" onClick={onClose} className="w-full text-xs font-bold shadow-sm">
                  Done / Close
                </Button>
              </div>
            </div>
          ) : (
            /* QR & 4-Digit Handshake Presentation */
            <div className="space-y-4">
              <div className="bg-slate-50 p-3 rounded-2xl border border-line text-xs flex items-center justify-between">
                <div className="text-left">
                  <span className="text-[10px] text-ink-3 uppercase font-bold">Invoice #{invoice.number}</span>
                  <div className="font-extrabold text-ink font-mono text-base">{formatMoney(invoice.amount_paise)}</div>
                </div>
                <div className="flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Expires in {formattedTime}</span>
                </div>
              </div>

              {/* QR Code Container */}
              <div className="flex flex-col items-center justify-center p-4 bg-white rounded-2xl border border-line shadow-xs">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Cash Handshake QR"
                    className="h-48 w-48 object-contain rounded-xl border border-slate-100 shadow-2xs"
                  />
                ) : (
                  <div className="h-48 w-48 flex items-center justify-center text-ink-3 text-xs">
                    <RefreshCw className="w-6 h-6 animate-spin text-accent" />
                  </div>
                )}
                <span className="text-[11px] text-ink-3 mt-2 font-medium">
                  Show this QR code to the Manager to scan
                </span>
              </div>

              {/* 4-Digit Backup Code */}
              <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-100 space-y-1.5">
                <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider">
                  Or Tell Manager this 4-Digit Handshake Code
                </span>
                <div className="flex items-center justify-center gap-2">
                  <div className="font-mono text-2xl font-black tracking-widest text-indigo-900 bg-white px-4 py-1.5 rounded-xl border border-indigo-200 shadow-2xs">
                    {generateMutation.data?.handshake_code || "••••"}
                  </div>
                  <button
                    onClick={handleCopyCode}
                    className="p-2 rounded-xl bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 transition"
                    title="Copy code"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => generateMutation.mutate(invoice.id)}
                  loading={generateMutation.isPending}
                  className="text-xs gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Regenerate QR</span>
                </Button>
                <Button variant="secondary" size="sm" onClick={onClose} className="text-xs">
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
