"use client";

import { useEffect, useState } from "react";
import { Download, Share2, X, Smartphone, Check } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function PwaManager() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(false);
  const [isIos, setIsIos] = useState<boolean>(false);
  const [showIosGuide, setShowIosGuide] = useState<boolean>(false);
  const [dismissed, setDismissed] = useState<boolean>(false);
  const [installedSuccessfully, setInstalledSuccessfully] = useState<boolean>(false);

  const [isMobileOrTablet, setIsMobileOrTablet] = useState<boolean>(false);

  useEffect(() => {
    // Check if device is mobile or tablet
    const userAgent = typeof window !== "undefined" ? window.navigator.userAgent.toLowerCase() : "";
    const isMobileDevice =
      /android|iphone|ipad|ipod|windows phone|mobile|tablet/i.test(userAgent) ||
      (typeof window !== "undefined" && window.innerWidth <= 1024);
    setIsMobileOrTablet(isMobileDevice);

    // 1. Register Service Worker
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          console.log("[PWA] Service Worker registered successfully with scope:", reg.scope);
        })
        .catch((err) => {
          console.warn("[PWA] Service Worker registration failed:", err);
        });
    }

    // 2. Check if running in standalone mode (already installed as an app)
    const checkStandalone = () => {
      const isStandaloneMode =
        window.matchMedia("(display-mode: standalone)").matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
        document.referrer.includes("android-app://");
      setIsStandalone(isStandaloneMode);
    };
    checkStandalone();

    // 3. Detect iOS
    const isIosDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIos(isIosDevice);

    // 4. Capture beforeinstallprompt event for Android / Chrome / Edge
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setInstalledSuccessfully(true);
      setTimeout(() => setInstalledSuccessfully(false), 5000);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setDeferredPrompt(null);
        setInstalledSuccessfully(true);
      }
    } else if (isIos) {
      setShowIosGuide(true);
    }
  };

  // If already opened as installed standalone app, dismissed, or desktop/laptop, don't show banner
  if (isStandalone || dismissed || !isMobileOrTablet) {
    return null;
  }

  // Show banner only if install prompt is available or iOS device on browser
  const showBanner = Boolean(deferredPrompt) || (isIos && !isStandalone);

  if (!showBanner && !installedSuccessfully) {
    return null;
  }

  return (
    <>
      {/* Toast confirmation after successful install */}
      {installedSuccessfully && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-xs font-bold text-white shadow-xl animate-fade-in">
          <Check className="w-4 h-4" />
          <span>App installed to your Home Screen!</span>
        </div>
      )}

      {/* Floating Modern Mobile Install Banner (Mobile & Tablets only) */}
      {showBanner && (
        <aside
          aria-label="Install App Banner"
          className="fixed bottom-16 sm:bottom-6 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-40 rounded-2xl bg-surface/95 backdrop-blur-md border border-line p-3.5 shadow-2xl transition-all animate-fade-in md:hidden"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-accent text-white flex items-center justify-center shrink-0 shadow-md">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-ink flex items-center gap-1.5">
                  <span>Install PG Mobile App</span>
                  <span className="text-[9px] font-extrabold bg-accent-soft text-accent-deep px-1.5 py-0.2 rounded-full">
                    PWA
                  </span>
                </h4>
                <p className="text-[11px] text-ink-3 mt-0.5 leading-snug">
                  Install on your phone for instant 1-tap access, fast loading &amp; full screen mode.
                </p>
              </div>
            </div>

            <button
              onClick={() => setDismissed(true)}
              className="text-ink-3 hover:text-ink p-1 -mr-1 -mt-1 rounded-lg"
              title="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <Button
              size="sm"
              onClick={handleInstallClick}
              className="w-full text-xs font-bold gap-1.5 shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Install to Phone</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setDismissed(true)}
              className="text-xs"
            >
              Later
            </Button>
          </div>
        </aside>
      )}

      {/* iOS Safari Install Guide Modal */}
      {showIosGuide && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in">
          <div className="w-full max-w-sm rounded-3xl bg-surface p-5 shadow-2xl border border-line text-ink space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-accent text-white flex items-center justify-center">
                  <Smartphone className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold">Install on iPhone / iPad</h3>
              </div>
              <button
                onClick={() => setShowIosGuide(false)}
                className="text-ink-3 hover:text-ink p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-ink-2 leading-relaxed">
              Apple iOS allows direct home screen install from Safari:
            </p>

            <div className="space-y-2.5 text-xs bg-slate-50 p-3.5 rounded-xl border border-line">
              <div className="flex items-center gap-2.5">
                <span className="h-6 w-6 rounded-full bg-accent-soft text-accent-deep font-bold flex items-center justify-center text-xs shrink-0">
                  1
                </span>
                <span>
                  Tap the <strong className="text-accent">Share button</strong> <Share2 className="inline w-3.5 h-3.5 text-accent mx-0.5" /> in Safari's bottom toolbar.
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="h-6 w-6 rounded-full bg-accent-soft text-accent-deep font-bold flex items-center justify-center text-xs shrink-0">
                  2
                </span>
                <span>
                  Scroll down and tap <strong className="text-ink">"Add to Home Screen"</strong> (⊞).
                </span>
              </div>
            </div>

            <Button
              className="w-full text-xs font-bold"
              onClick={() => setShowIosGuide(false)}
            >
              Got it!
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
