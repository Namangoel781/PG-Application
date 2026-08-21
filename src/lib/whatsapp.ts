/**
 * Client-side WhatsApp utilities for 1-click messaging across the platform.
 */

export function normalizePhone(rawPhone: string): string {
  if (!rawPhone) return "";
  let digits = rawPhone.replace(/\D/g, "");
  if (digits.length === 10) {
    digits = `91${digits}`;
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = `91${digits.slice(1)}`;
  }
  return digits;
}

export function generateWhatsAppLink(rawPhone: string, message: string): string {
  const clean = normalizePhone(rawPhone);
  return `https://wa.me/${clean}?text=${encodeURIComponent(message)}`;
}

export function openWhatsApp(rawPhone: string, message: string): void {
  const link = generateWhatsAppLink(rawPhone, message);
  if (typeof window !== "undefined") {
    window.open(link, "_blank", "noopener,noreferrer");
  }
}
