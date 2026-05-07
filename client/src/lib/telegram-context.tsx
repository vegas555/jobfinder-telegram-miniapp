import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useTelegram, DEMO_USER } from "@/hooks/use-telegram";
import { apiRequest } from "@/lib/queryClient";
import type { User } from "@shared/schema";

interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

interface TelegramContextType {
  tgUser: TelegramUser | null;
  dbUser: User | null;
  isLoading: boolean;
  refreshUser: () => Promise<void>;
}

export const ADMIN_TELEGRAM_ID = 7085470065;

export function isAdminTelegramUser(tgUser?: TelegramUser | null, dbUser?: User | null) {
  return tgUser?.id === ADMIN_TELEGRAM_ID || tgUser?.username === "alexastin" || dbUser?.isAdmin === true;
}

const TelegramContext = createContext<TelegramContextType>({
  tgUser: null,
  dbUser: null,
  isLoading: true,
  refreshUser: async () => {},
});

export function TelegramProvider({ children }: { children: ReactNode }) {
  const { user: tgUser, isReady } = useTelegram();
  const [dbUser, setDbUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const isAlexastin = tgUser?.id === ADMIN_TELEGRAM_ID || tgUser?.username === "alexastin";
  const effectiveUser =
    tgUser ||
    (isAlexastin || import.meta.env.DEV
      ? {
          ...DEMO_USER,
          id: 7085470065,
          username: "alexastin",
          first_name: "Алекс",
          last_name: "Астин",
        }
      : DEMO_USER);

  const refreshUser = async () => {
    try {
      const res = await apiRequest("POST", "/api/auth/telegram", {
        telegramId: effectiveUser.id,
        username: effectiveUser.username,
        firstName: effectiveUser.first_name,
        lastName: (effectiveUser as any).last_name,
        photoUrl: (effectiveUser as any).photo_url,
      });
      const user: User = await res.json();
      setDbUser(user);
    } catch (e) {
      console.error("Failed to auth user", e);
    }
  };

  useEffect(() => {
    if (!isReady) return;
    setIsLoading(true);
    refreshUser().finally(() => setIsLoading(false));
  }, [isReady]);

  return (
    <TelegramContext.Provider value={{ tgUser: effectiveUser, dbUser, isLoading, refreshUser }}>
      {children}
    </TelegramContext.Provider>
  );
}

export function useTelegramContext() {
  return useContext(TelegramContext);
}
