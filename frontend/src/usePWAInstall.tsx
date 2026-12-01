import { useEffect, useState } from "react";
import { Download, Smartphone, WifiOff, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIOSDevice);

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return isOnline;
}

export function PWAInstallButton({
  className = "",
  variant = "pill",
  onAfterClick,
}: {
  className?: string;
  variant?: "pill" | "menu" | "sidebar";
  onAfterClick?: () => void;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    const label = "Install Web App";
    if (variant === "sidebar") {
      return (
        <button
          type="button"
          className={`nav-item pwa-sidebar-btn ${className}`}
          onClick={() => {
            onAfterClick?.();
            void install();
          }}
        >
          <Download size={18} />
          <span>{label}</span>
        </button>
      );
    }
    if (variant === "menu") {
      return (
        <button
          type="button"
          role="menuitem"
          className={`public-menu-item ${className}`}
          onClick={() => {
            onAfterClick?.();
            void install();
          }}
        >
          <Download size={17} />
          <span>{label}</span>
        </button>
      );
    }
    return (
      <button
        type="button"
        className={`button button-outline pwa-install-btn ${className}`}
        onClick={() => {
          onAfterClick?.();
          void install();
        }}
      >
        <Download size={16} />
        <span>{label}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        {variant === "sidebar" ? (
          <button
            type="button"
            className={`nav-item pwa-sidebar-btn ${className}`}
            onClick={() => setShowIOSGuide(true)}
          >
            <Smartphone size={18} />
            <span>Install App</span>
          </button>
        ) : variant === "menu" ? (
          <button
            type="button"
            role="menuitem"
            className={`public-menu-item ${className}`}
            onClick={() => setShowIOSGuide(true)}
          >
            <Smartphone size={17} />
            <span>Install Web App</span>
          </button>
        ) : (
          <button
            type="button"
            className={`button button-outline pwa-install-btn ${className}`}
            onClick={() => setShowIOSGuide(true)}
          >
            <Smartphone size={16} />
            <span>Install on iPhone</span>
          </button>
        )}

        {showIOSGuide && (
          <div className="modal-scrim" role="dialog" aria-modal="true" aria-label="Install LASU ScholarMatch">
            <div className="guide-modal pwa-ios-modal">
              <div className="guide-head">
                <div>
                  <span className="eyebrow">INSTALL WEB APP</span>
                  <h2>Add LASU ScholarMatch to your Home Screen</h2>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Close install instructions"
                  onClick={() => setShowIOSGuide(false)}
                >
                  <X size={18} />
                </button>
              </div>
              <div className="pwa-ios-steps">
                <p>1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.</p>
                <p>2. Scroll down and tap <strong>Add to Home Screen</strong>.</p>
                <p>3. Tap <strong>Add</strong> to launch ScholarMatch like a native app.</p>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => setShowIOSGuide(false)}
                >
                  Got it
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="offline-toast" role="status" aria-live="polite">
      <WifiOff size={15} />
      <span>Offline mode — cached pages remain available</span>
    </div>
  );
}
