"use client";

import { Button } from "./Button";

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-xs p-0 sm:p-4 md:p-6 animate-fade-in"
      onClick={onClose}
    >
      <div
        className={`w-full ${wide ? "max-w-3xl" : "max-w-lg"} max-h-[92dvh] sm:max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-line bg-surface shadow-2xl animate-slide-in sm:animate-fade-in overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-line px-4 sm:px-5 py-3.5 shrink-0 bg-surface">
          <h2 className="text-sm sm:text-base font-bold text-ink truncate pr-2">{title}</h2>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-sm text-ink-3 hover:bg-bg hover:text-ink cursor-pointer shrink-0 transition"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 overscroll-contain">
          {children}
        </div>
      </div>
    </div>
  );
}

export function SidePanel({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs transition-opacity animate-fade-in" onClick={onClose}>
      <div
        className="fixed inset-y-0 right-0 z-[100] flex h-full w-full max-w-full sm:max-w-md flex-col border-l border-line bg-surface shadow-2xl animate-in slide-in-from-right duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-4 sm:px-5 py-4 shrink-0 bg-surface">
          <h2 className="text-sm sm:text-base font-bold text-ink truncate pr-2">{title}</h2>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg p-1 text-ink-3 hover:bg-bg hover:text-ink transition text-sm font-bold shrink-0"
            aria-label="Close side panel"
          >
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 overscroll-contain">{children}</div>
      </div>
    </div>
  );
}

export { Button };
