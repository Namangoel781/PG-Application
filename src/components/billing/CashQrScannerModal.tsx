"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Html5Qrcode } from "html5-qrcode";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Field, TextInput } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { Camera, Hash, CheckCircle2, AlertTriangle, RefreshCw, X } from "lucide-react";

interface Props {
  open: boolean;
  onClose: () => void;
  onVerified?: () => void;
}

export function CashQrScannerModal({ open, onClose, onVerified }: Props) {
  const { push } = useToast();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<"camera" | "code">("camera");
  const [manualCode, setManualCode] = useState<string>("");
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const readerElementId = "cash-qr-reader";

  // Verification Mutation
  const verifyMutation = useMutation({
    mutationFn: async (payload: { qr_token?: string; handshake_code?: string }) => {
      return api<{
        success: boolean;
        tenant_name: string;
        room_number: string;
        property_name: string;
        amount_paise: number;
        verified_at: string;
      }>("/payments/cash-verify", {
        method: "POST",
        body: payload,
      });
    },
    onSuccess: (data) => {
      push(
        `✓ Verified cash of ${formatMoney(data.amount_paise)} from ${data.tenant_name} (Rm ${data.room_number})!`
      );
      qc.invalidateQueries({ queryKey: ["invoices"] });
      qc.invalidateQueries({ queryKey: ["payments"] });
      qc.invalidateQueries({ queryKey: ["cash-ledger"] });
      if (onVerified) onVerified();
    },
    onError: (err: Error) => {
      push(err.message, "error");
    },
  });

  // Start Camera Scanner when Modal Opens on Camera tab
  useEffect(() => {
    let isMounted = true;

    if (open && activeTab === "camera" && !verifyMutation.isSuccess) {
      setCameraError(null);
      const timer = setTimeout(async () => {
        try {
          if (!scannerRef.current) {
            scannerRef.current = new Html5Qrcode(readerElementId);
          }

          const cameras = await Html5Qrcode.getCameras();
          if (!cameras || cameras.length === 0) {
            if (isMounted) setCameraError("No camera found on this device.");
            return;
          }

          // Prefer back environment camera on phones
          const cameraId = cameras[cameras.length - 1].id;

          await scannerRef.current.start(
            cameraId,
            {
              fps: 10,
              qrbox: { width: 220, height: 220 },
              aspectRatio: 1.0,
            },
            (decodedText) => {
              // Successfully decoded QR code
              if (decodedText.startsWith("cash_") && !verifyMutation.isPending) {
                // Stop scanner
                if (scannerRef.current?.isScanning) {
                  scannerRef.current.stop().catch(() => {});
                }
                verifyMutation.mutate({ qr_token: decodedText });
              }
            },
            () => {}
          );
          if (isMounted) setCameraActive(true);
        } catch (err: any) {
          console.warn("Camera init error:", err);
          if (isMounted) {
            setCameraError(
              err.name === "NotAllowedError"
                ? "Camera permission denied. Please allow camera access or use the 4-Digit Code tab."
                : "Unable to start camera. Please switch to the 4-Digit Code tab."
            );
          }
        }
      }, 300);

      return () => {
        isMounted = false;
        clearTimeout(timer);
        if (scannerRef.current && scannerRef.current.isScanning) {
          scannerRef.current.stop().catch(() => {});
        }
      };
    } else {
      if (scannerRef.current && scannerRef.current.isScanning) {
        scannerRef.current.stop().catch(() => {});
      }
    }
  }, [open, activeTab, verifyMutation.isSuccess]);

  // Clean up when modal closes
  const handleClose = () => {
    if (scannerRef.current && scannerRef.current.isScanning) {
      scannerRef.current.stop().catch(() => {});
    }
    verifyMutation.reset();
    setManualCode("");
    onClose();
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualCode.trim().length >= 4) {
      verifyMutation.mutate({ handshake_code: manualCode.trim() });
    }
  };

  return (
    <Modal open={open} onClose={handleClose} title="Scan & Verify Cash Payment">
      <div className="space-y-4 text-xs">
        {verifyMutation.isSuccess && verifyMutation.data ? (
          /* Verified Success Card */
          <div className="py-6 text-center space-y-3 animate-fade-in">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 ring-8 ring-emerald-50">
              <CheckCircle2 className="h-10 w-10" />
            </div>
            <h3 className="text-base font-extrabold text-ink">Cash Payment Verified &amp; Settled</h3>
            <div className="bg-slate-50 p-3.5 rounded-2xl border border-line text-left space-y-1.5 max-w-sm mx-auto">
              <div className="flex justify-between">
                <span className="text-ink-3">Resident:</span>
                <span className="font-bold text-ink">{verifyMutation.data.tenant_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-3">Property / Room:</span>
                <span className="font-semibold text-ink">
                  {verifyMutation.data.property_name} (Rm {verifyMutation.data.room_number})
                </span>
              </div>
              <div className="flex justify-between border-t border-line pt-1.5">
                <span className="font-bold text-ink-2">Amount Collected:</span>
                <span className="font-extrabold font-mono text-emerald-700 text-sm">
                  {formatMoney(verifyMutation.data.amount_paise)}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-ink-3">
              Official GST receipt sent to tenant's WhatsApp and added to your Cash-in-Hand balance.
            </p>
            <div className="pt-2">
              <Button variant="primary" onClick={handleClose} className="w-full text-xs font-bold">
                Done
              </Button>
            </div>
          </div>
        ) : (
          /* Scanner / Code Tabs */
          <div className="space-y-3">
            {/* Tabs */}
            <div className="flex rounded-xl bg-bg p-1 border border-line">
              <button
                type="button"
                onClick={() => setActiveTab("camera")}
                className={`flex-1 py-1.5 rounded-lg font-bold flex items-center justify-center gap-1.5 transition ${
                  activeTab === "camera"
                    ? "bg-surface text-accent shadow-xs"
                    : "text-ink-3 hover:text-ink"
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Camera Scanner</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("code")}
                className={`flex-1 py-1.5 rounded-lg font-bold flex items-center justify-center gap-1.5 transition ${
                  activeTab === "code"
                    ? "bg-surface text-accent shadow-xs"
                    : "text-ink-3 hover:text-ink"
                }`}
              >
                <Hash className="w-3.5 h-3.5" />
                <span>4-Digit Code</span>
              </button>
            </div>

            {/* TAB 1: Camera Scanner */}
            {activeTab === "camera" && (
              <div className="space-y-3">
                <div className="relative overflow-hidden rounded-2xl bg-black aspect-square max-w-[280px] mx-auto border-2 border-accent/40 shadow-md">
                  <div id={readerElementId} className="w-full h-full" />
                  {verifyMutation.isPending && (
                    <div className="absolute inset-0 bg-slate-900/80 backdrop-blur-xs flex flex-col items-center justify-center text-white gap-2">
                      <RefreshCw className="w-8 h-8 animate-spin text-accent" />
                      <span className="text-xs font-bold">Verifying Cash Handshake...</span>
                    </div>
                  )}
                </div>

                {cameraError ? (
                  <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-800 text-[11px] space-y-1.5">
                    <div className="flex items-center gap-1.5 font-bold">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>{cameraError}</span>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setActiveTab("code")}
                      className="w-full text-xs"
                    >
                      Switch to 4-Digit Code Entry
                    </Button>
                  </div>
                ) : (
                  <p className="text-center text-[11px] text-ink-3">
                    Point camera at the QR code displayed on the resident's mobile screen.
                  </p>
                )}
              </div>
            )}

            {/* TAB 2: Manual 4-Digit OTP Code */}
            {activeTab === "code" && (
              <form onSubmit={handleManualSubmit} className="space-y-4 py-2">
                <Field
                  label="Resident's 4-Digit Handshake Code"
                  hint="Ask the tenant for the 4-digit code shown below their QR code."
                >
                  <TextInput
                    type="text"
                    maxLength={6}
                    autoFocus
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="e.g. 4829"
                    className="text-center font-mono text-2xl tracking-widest font-black"
                    required
                  />
                </Field>

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full text-xs font-bold gap-1.5"
                  loading={verifyMutation.isPending}
                  disabled={manualCode.length < 4}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Verify &amp; Settle Cash</span>
                </Button>
              </form>
            )}

            <div className="pt-2 border-t border-line flex justify-end">
              <Button variant="secondary" size="sm" onClick={handleClose}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
