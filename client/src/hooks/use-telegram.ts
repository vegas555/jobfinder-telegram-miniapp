import { useEffect, useState } from "react";

declare global {
  interface Window {
    Telegram?: {
      WebApp: {
        ready: () => void;
        expand: () => void;
        close: () => void;
        MainButton: {
          text: string;
          show: () => void;
          hide: () => void;
          onClick: (fn: () => void) => void;
          offClick: (fn: () => void) => void;
          setParams: (params: { text?: string; color?: string; text_color?: string }) => void;
          isVisible: boolean;
        };
        BackButton: {
          show: () => void;
          hide: () => void;
          onClick: (fn: () => void) => void;
          offClick: (fn: () => void) => void;
          isVisible: boolean;
        };
        initDataUnsafe: {
          user?: {
            id: number;
            first_name: string;
            last_name?: string;
            username?: string;
            photo_url?: string;
          };
          start_param?: string;
        };
        initData: string;
        colorScheme: "light" | "dark";
        themeParams: {
          bg_color?: string;
          text_color?: string;
          hint_color?: string;
          link_color?: string;
          button_color?: string;
          button_text_color?: string;
          secondary_bg_color?: string;
        };
        isExpanded: boolean;
        viewportHeight: number;
        viewportStableHeight: number;
        sendData: (data: string) => void;
        openTelegramLink: (url: string) => void;
        openLink: (url: string) => void;
        showAlert: (message: string, callback?: () => void) => void;
        showConfirm: (message: string, callback: (confirmed: boolean) => void) => void;
        requestContact: (callback: (result: boolean) => void) => void;
        openInvoice: (url: string, callback?: (status: string) => void) => void;
        HapticFeedback: {
          impactOccurred: (style: "light" | "medium" | "heavy" | "rigid" | "soft") => void;
          notificationOccurred: (type: "error" | "success" | "warning") => void;
          selectionChanged: () => void;
        };
        version: string;
        platform: string;
      };
    };
  }
}

export function useTelegram() {
  const tg = window.Telegram?.WebApp;
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    if (tg) {
      tg.ready();
      tg.expand();
      setIsReady(true);
    } else {
      setIsReady(true);
    }
  }, [tg]);

  const user = tg?.initDataUnsafe?.user;
  const colorScheme = tg?.colorScheme || "light";

  return {
    tg,
    user,
    colorScheme,
    isReady,
    isDark: colorScheme === "dark",
    openInvoice: (url: string, callback?: (status: string) => void) => {
      tg?.openInvoice(url, callback);
    },
    haptic: tg?.HapticFeedback,
    showAlert: (msg: string, cb?: () => void) => tg?.showAlert(msg, cb),
    showConfirm: (msg: string, cb: (ok: boolean) => void) => tg?.showConfirm(msg, cb),
  };
}

export function getTelegramUser() {
  return window.Telegram?.WebApp?.initDataUnsafe?.user;
}

export const DEMO_USER = {
  id: 123456789,
  first_name: "Алексей",
  last_name: "Иванов",
  username: "alex_ivanov",
  photo_url: undefined,
};
