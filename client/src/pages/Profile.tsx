import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  Crown, Star, ChevronRight, Bookmark, Award, Settings, AlertTriangle, CheckCircle
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useTelegramContext } from "@/lib/telegram-context";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { PLANS } from "@shared/schema";
import type { Subscription } from "@shared/schema";

const planColors = {
  free: "from-zinc-400 to-zinc-500",
  basic: "from-blue-500 to-blue-600",
  pro: "from-purple-500 to-indigo-600",
};

export default function Profile() {
  const { dbUser, tgUser, isLoading } = useTelegramContext();
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const telegramId = tgUser?.id;
  const isAdmin = dbUser?.isAdmin === true;

  const { data: subscriptions } = useQuery<Subscription[]>({
    queryKey: [`/api/users/${telegramId}/subscriptions`],
    queryFn: () => fetch(`/api/users/${telegramId}/subscriptions`).then(r => r.json()),
    enabled: !!telegramId,
  });

  const { data: maintenanceData } = useQuery<{ enabled: boolean; message: string }>({
    queryKey: ["/api/maintenance"],
    queryFn: () => fetch("/api/maintenance").then(r => r.json()),
    enabled: isAdmin,
  });

  const toggleMaintenance = useMutation({
    mutationFn: async (enabled: boolean) => {
      const res = await apiRequest("POST", "/api/maintenance", {
        telegramId: String(telegramId),
        enabled,
      });
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["/api/maintenance"], data);
      toast({
        title: data.enabled ? "🔧 Тех. работы включены" : "✅ Тех. работы отключены",
        description: data.enabled
          ? "Все пользователи видят сообщение о тех. работах"
          : "Приложение снова доступно всем",
        duration: 3000,
      });
    },
    onError: () => {
      toast({ title: "Ошибка", description: "Не удалось изменить статус", variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 pb-24 pt-12 px-4">
        <Skeleton className="h-32 rounded-2xl mb-4" />
        <Skeleton className="h-24 rounded-2xl mb-4" />
        <Skeleton className="h-24 rounded-2xl" />
      </div>
    );
  }

  const planId = (dbUser?.planId || "free") as keyof typeof PLANS;
  const plan = PLANS[planId];
  const gradientClass = planColors[planId];
  const planExpiry = dbUser?.planExpiresAt
    ? new Date(dbUser.planExpiresAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })
    : null;

  const displayName = [tgUser?.first_name, tgUser?.last_name].filter(Boolean).join(" ") || "Пользователь";
  const username = tgUser?.username ? `@${tgUser.username}` : null;

  const paidSubs = subscriptions?.filter(s => s.status === "paid") || [];
  const totalStars = paidSubs.reduce((acc, s) => acc + s.starsAmount, 0);

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 pb-24">
      <div className={`bg-gradient-to-br ${gradientClass} pt-10 pb-8 px-4`}>
        <div className="max-w-lg mx-auto">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-white/20 flex items-center justify-center text-2xl font-bold text-white">
              {(displayName[0] || "У").toUpperCase()}
            </div>
            <div className="flex-1">
              <h1 className="text-white text-xl font-bold">{displayName}</h1>
              {username && <p className="text-white/70 text-sm mt-0.5">{username}</p>}
              <div className="flex items-center gap-2 mt-2">
                <div className="flex items-center gap-1.5 bg-white/20 rounded-full px-3 py-1">
                  {planId !== "free" && <Crown size={12} className="text-amber-300" />}
                  {planId === "free" && <Star size={12} className="text-white/70" />}
                  <span className="text-white text-xs font-semibold">{plan.name}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 mt-5">
            <div className="bg-white/15 rounded-xl p-3 text-center">
              <p className="text-white font-bold text-lg">{paidSubs.length}</p>
              <p className="text-white/70 text-[11px] mt-0.5">Оплат</p>
            </div>
            <div className="bg-white/15 rounded-xl p-3 text-center">
              <p className="text-white font-bold text-lg">⭐ {totalStars}</p>
              <p className="text-white/70 text-[11px] mt-0.5">Stars потрачено</p>
            </div>
            <div className="bg-white/15 rounded-xl p-3 text-center">
              <p className="text-white font-bold text-lg">
                {planId !== "free" ? "✓" : "—"}
              </p>
              <p className="text-white/70 text-[11px] mt-0.5">Статус</p>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 pt-5 space-y-4">
        <div className="bg-white dark:bg-zinc-800 rounded-2xl border border-zinc-100 dark:border-zinc-700 overflow-hidden">
          <div className="p-4 border-b border-zinc-100 dark:border-zinc-700">
            <h2 className="font-bold text-zinc-900 dark:text-zinc-100">Текущий тариф</h2>
          </div>
          <div className="p-4">
            <div className="flex items-center gap-3">
              <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${gradientClass} flex items-center justify-center`}>
                <Award size={20} className="text-white" />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">{plan.name}</p>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {planId === "free" ? "Бесплатный" : `${plan.price} ${plan.period}`}
                </p>
              </div>
              {planId !== "free" && planExpiry && (
                <div className="text-right">
                  <p className="text-xs text-zinc-400">Активен до</p>
                  <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{planExpiry}</p>
                </div>
              )}
            </div>

            <div className="mt-4 space-y-1.5">
              {plan.features.map((f, i) => (
                <p key={i} className="text-sm text-zinc-600 dark:text-zinc-400 flex items-center gap-2">
                  <span className="w-4 h-4 rounded-full bg-zinc-100 dark:bg-zinc-700 flex items-center justify-center text-[10px]">✓</span>
                  {f}
                </p>
              ))}
            </div>

            <Button
              onClick={() => navigate("/plans")}
              variant="outline"
              className="w-full mt-4 text-sm font-semibold"
              data-testid="btn-change-plan"
            >
              {planId === "free" ? "Улучшить тариф" : "Сменить тариф"}
            </Button>
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-800 rounded-2xl border border-zinc-100 dark:border-zinc-700 overflow-hidden">
          <button
            onClick={() => navigate("/saved")}
            className="flex items-center gap-3 p-4 w-full hover:bg-zinc-50 dark:hover:bg-zinc-700/50 transition-colors"
            data-testid="btn-go-saved"
          >
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950 flex items-center justify-center">
              <Bookmark size={17} className="text-blue-600 dark:text-blue-400" />
            </div>
            <div className="flex-1 text-left">
              <p className="font-medium text-zinc-900 dark:text-zinc-100 text-sm">Сохранённые вакансии</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Просматривайте в любое время</p>
            </div>
            <ChevronRight size={16} className="text-zinc-400" />
          </button>
        </div>

        {paidSubs.length > 0 && (
          <div className="bg-white dark:bg-zinc-800 rounded-2xl border border-zinc-100 dark:border-zinc-700 overflow-hidden">
            <div className="p-4 border-b border-zinc-100 dark:border-zinc-700">
              <h2 className="font-bold text-zinc-900 dark:text-zinc-100 text-sm">История платежей</h2>
            </div>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-700">
              {paidSubs.slice(0, 5).map((sub) => {
                const subPlan = PLANS[sub.planId as keyof typeof PLANS];
                return (
                  <div key={sub.id} className="flex items-center gap-3 p-4">
                    <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950 flex items-center justify-center">
                      <Star size={14} className="text-amber-500" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{subPlan?.name || sub.planId}</p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {new Date(sub.createdAt!).toLocaleDateString("ru-RU")}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">⭐ {sub.starsAmount}</p>
                      <Badge variant="secondary" className="text-[10px] h-4 px-1.5 bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 border-0">
                        Оплачено
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="bg-white dark:bg-zinc-800 rounded-2xl border border-zinc-100 dark:border-zinc-700 overflow-hidden">
          <div className="p-4 border-b border-zinc-100 dark:border-zinc-700">
            <h2 className="font-bold text-zinc-900 dark:text-zinc-100 text-sm">Информация</h2>
          </div>
          <div className="divide-y divide-zinc-100 dark:divide-zinc-700">
            <div className="flex items-center gap-3 p-4">
              <span className="text-sm text-zinc-500 dark:text-zinc-400 flex-1">ID пользователя</span>
              <span className="text-sm font-mono text-zinc-700 dark:text-zinc-300">{tgUser?.id || "—"}</span>
            </div>
            <div className="flex items-center gap-3 p-4">
              <span className="text-sm text-zinc-500 dark:text-zinc-400 flex-1">Версия приложения</span>
              <span className="text-sm text-zinc-700 dark:text-zinc-300">1.0.0</span>
            </div>
          </div>
        </div>

        {isAdmin && (
          <div className="bg-white dark:bg-zinc-800 rounded-2xl border-2 border-amber-200 dark:border-amber-800 overflow-hidden" data-testid="admin-panel">
            <div className="p-4 border-b border-amber-100 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/50 flex items-center gap-2">
              <Settings size={16} className="text-amber-600 dark:text-amber-400" />
              <h2 className="font-bold text-amber-900 dark:text-amber-100 text-sm">Панель администратора</h2>
              <span className="ml-auto text-[10px] font-bold bg-amber-200 dark:bg-amber-800 text-amber-800 dark:text-amber-200 px-2 py-0.5 rounded-full">ADMIN</span>
            </div>

            <div className="p-4">
              <div className="flex items-start gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                  maintenanceData?.enabled
                    ? "bg-red-100 dark:bg-red-950"
                    : "bg-green-100 dark:bg-green-950"
                }`}>
                  {maintenanceData?.enabled
                    ? <AlertTriangle size={18} className="text-red-600 dark:text-red-400" />
                    : <CheckCircle size={18} className="text-green-600 dark:text-green-400" />
                  }
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm">Технические работы</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                    {maintenanceData?.enabled
                      ? "Включено — пользователи видят сообщение об остановке"
                      : "Выключено — приложение работает в штатном режиме"
                    }
                  </p>
                  {maintenanceData?.enabled && (
                    <p className="text-xs text-red-600 dark:text-red-400 mt-1.5 font-medium bg-red-50 dark:bg-red-950/50 px-2 py-1 rounded-lg">
                      🔧 The bot is temporarily undergoing maintenance
                    </p>
                  )}
                </div>
                <Switch
                  checked={maintenanceData?.enabled ?? false}
                  onCheckedChange={(val) => toggleMaintenance.mutate(val)}
                  disabled={toggleMaintenance.isPending}
                  data-testid="switch-maintenance"
                  className="flex-shrink-0"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
