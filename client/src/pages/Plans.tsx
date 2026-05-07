import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Check, Crown, Star, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTelegramContext } from "@/lib/telegram-context";
import { useTelegram } from "@/hooks/use-telegram";
import { apiRequest } from "@/lib/queryClient";
import { PLANS } from "@shared/schema";
import { useToast } from "@/hooks/use-toast";
import { isAdminTelegramUser } from "@/lib/telegram-context";

const planIcons = {
  free: Star,
  basic: Zap,
  pro: Crown,
};

const planColors = {
  free: "from-zinc-400 to-zinc-500",
  basic: "from-blue-500 to-blue-600",
  pro: "from-purple-500 to-indigo-600",
};

const planBadgeColors = {
  free: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
  basic: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
  pro: "bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300",
};

const VISIBLE_PLANS = ["free", "basic", "pro"] as const;

export default function Plans() {
  const { dbUser, tgUser, refreshUser } = useTelegramContext();
  const { tg } = useTelegram();
  const { toast } = useToast();
  const [processingPlanId, setProcessingPlanId] = useState<string | null>(null);
  const [proVariant, setProVariant] = useState<"pro_weekly" | "pro">("pro_weekly");

  const hasTgUser = !!(tg && (tg as any).initDataUnsafe?.user);
  const supportsOpenInvoice = hasTgUser && !!(tg as any).isVersionAtLeast?.('6.1');
  const isWebVersion = !hasTgUser;

  const subscribeMutation = useMutation({
    mutationFn: async (planId: string) => {
      const plan = PLANS[planId as keyof typeof PLANS];
      if (!plan || plan.id === "free" || !dbUser) return;

      setProcessingPlanId(planId);

      const invoiceRes = await apiRequest("POST", "/api/subscriptions/create-invoice", {
        userId: dbUser.id,
        planId,
      });
      const invoiceData = await invoiceRes.json();

      if (!invoiceData.invoiceUrl) {
        throw new Error("No invoice URL returned");
      }

      if (supportsOpenInvoice) {
        return new Promise<void>((resolve, reject) => {
          tg!.openInvoice(
            invoiceData.invoiceUrl,
            async (status: string) => {
              if (status === "paid") {
                try {
                  await apiRequest("POST", "/api/subscriptions/confirm", {
                    subscriptionId: invoiceData.subscriptionId,
                    telegramId: String(tgUser?.id),
                    planId,
                  });
                  await refreshUser();
                  toast({ title: "Подписка оформлена! 🎉", description: `Тариф "${plan.name}" активирован` });
                  resolve();
                } catch (e) {
                  reject(e);
                }
              } else if (status === "cancelled") {
                toast({ title: "Оплата отменена", variant: "destructive" });
                resolve();
              } else {
                resolve();
              }
            }
          );
        });
      } else {
        window.open(invoiceData.invoiceUrl, "_blank");
        toast({
          title: "Открываем оплату в Telegram",
          description: "После оплаты вернитесь и обновите страницу для активации тарифа",
        });
      }
    },
    onSettled: () => setProcessingPlanId(null),
    onError: (err: any) => {
      console.error("[Plans] Payment error:", err);
      toast({ title: "Ошибка оплаты", description: "Попробуйте ещё раз", variant: "destructive" });
      setProcessingPlanId(null);
    },
  });

  const currentPlanId = isAdminTelegramUser(tgUser, dbUser) ? "pro" : (dbUser?.planId || "free");
  const planExpiry = dbUser?.planExpiresAt
    ? new Date(dbUser.planExpiresAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })
    : null;

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 pb-24">
      <div className="bg-gradient-to-br from-indigo-600 via-purple-700 to-pink-700 pt-10 pb-8 px-4">
        <div className="max-w-lg mx-auto text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-white/20 rounded-2xl mb-4">
            <Crown size={28} className="text-amber-300" />
          </div>
          <h1 className="text-white text-2xl font-bold">Выберите тариф</h1>
          <p className="text-indigo-200 text-sm mt-2">Оплата Telegram Stars — быстро и безопасно</p>

          {currentPlanId !== "free" && (
            <div className="mt-4 inline-flex items-center gap-2 bg-white/20 rounded-xl px-4 py-2">
              <Crown size={14} className="text-amber-300" />
              <span className="text-white text-sm font-semibold">
                Ваш тариф: {PLANS[currentPlanId as keyof typeof PLANS]?.name}
                {planExpiry && ` · до ${planExpiry}`}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 pt-5 space-y-4">
        {VISIBLE_PLANS.map((planKey) => {
          const plan = PLANS[planKey];
          const Icon = planIcons[planKey];
          const gradientClass = planColors[planKey];
          const badgeClass = planBadgeColors[planKey];
          const isCurrent = currentPlanId === planKey;
          const isPro = planKey === "pro";

          const activePlanId = isPro ? proVariant : planKey;
          const activePlan = PLANS[activePlanId as keyof typeof PLANS];

          return (
            <div
              key={planKey}
              className={`relative bg-white dark:bg-zinc-800 rounded-2xl border-2 overflow-hidden transition-all ${
                isCurrent
                  ? "border-blue-500 dark:border-blue-500"
                  : isPro
                  ? "border-purple-300 dark:border-purple-700"
                  : "border-zinc-100 dark:border-zinc-700"
              }`}
              data-testid={`plan-card-${planKey}`}
            >
              {isPro && !isCurrent && (
                <div className="absolute top-0 right-0 bg-purple-500 text-white text-[10px] font-bold px-3 py-1 rounded-bl-xl">
                  ВЫГОДНО
                </div>
              )}
              {isCurrent && (
                <div className="absolute top-0 right-0 bg-blue-500 text-white text-[10px] font-bold px-3 py-1 rounded-bl-xl">
                  ТЕКУЩИЙ
                </div>
              )}

              <div className="p-5">
                <div className="flex items-center gap-3 mb-4">
                  <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${gradientClass} flex items-center justify-center`}>
                    <Icon size={20} className="text-white" />
                  </div>
                  <div>
                    <h3 className="font-bold text-zinc-900 dark:text-zinc-100 text-[17px]">{plan.name}</h3>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className={`inline-flex items-center gap-1 text-sm font-bold px-2 py-0.5 rounded-lg ${badgeClass}`}>
                        {planKey !== "free" && <span>⭐</span>}
                        {isPro ? activePlan.price : plan.price}
                      </span>
                      {(isPro ? activePlan.period : plan.period) && (
                        <span className="text-xs text-zinc-400">{isPro ? activePlan.period : plan.period}</span>
                      )}
                    </div>
                  </div>
                </div>

                {isPro && (
                  <div className="flex gap-2 mb-4 p-1 bg-zinc-100 dark:bg-zinc-700/60 rounded-xl">
                    <button
                      onClick={() => setProVariant("pro_weekly")}
                      className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-all ${
                        proVariant === "pro_weekly"
                          ? "bg-white dark:bg-zinc-600 text-purple-700 dark:text-purple-300 shadow-sm"
                          : "text-zinc-500 dark:text-zinc-400"
                      }`}
                      data-testid="btn-pro-weekly"
                    >
                      1 неделя · 500 ⭐
                    </button>
                    <button
                      onClick={() => setProVariant("pro")}
                      className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-all ${
                        proVariant === "pro"
                          ? "bg-white dark:bg-zinc-600 text-purple-700 dark:text-purple-300 shadow-sm"
                          : "text-zinc-500 dark:text-zinc-400"
                      }`}
                      data-testid="btn-pro-monthly"
                    >
                      1 месяц · 1300 ⭐
                    </button>
                  </div>
                )}

                <div className="space-y-2 mb-5">
                  {plan.features.map((feature, i) => (
                    <div key={i} className="flex items-start gap-2.5">
                      <div className={`w-4 h-4 rounded-full bg-gradient-to-br ${gradientClass} flex items-center justify-center flex-shrink-0 mt-0.5`}>
                        <Check size={10} className="text-white" strokeWidth={3} />
                      </div>
                      <span className="text-sm text-zinc-700 dark:text-zinc-300">{feature}</span>
                    </div>
                  ))}
                </div>

                {planKey === "free" ? (
                  <div className={`w-full h-10 rounded-xl flex items-center justify-center text-sm font-medium ${
                    isCurrent
                      ? "bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400"
                      : "bg-zinc-100 dark:bg-zinc-700 text-zinc-500 dark:text-zinc-400"
                  }`}>
                    {isCurrent ? "✓ Текущий тариф" : "Доступен бесплатно"}
                  </div>
                ) : isCurrent ? (
                  <div className="w-full h-10 rounded-xl bg-blue-50 dark:bg-blue-950 flex items-center justify-center text-sm font-semibold text-blue-600 dark:text-blue-400">
                    ✓ Активен
                    {planExpiry && <span className="ml-2 text-xs text-blue-400">до {planExpiry}</span>}
                  </div>
                ) : (
                  <Button
                    onClick={() => subscribeMutation.mutate(activePlanId)}
                    disabled={subscribeMutation.isPending}
                    className={`w-full h-10 font-semibold bg-gradient-to-r ${gradientClass} text-white border-0 hover:opacity-90`}
                    data-testid={`btn-subscribe-${planKey}`}
                  >
                    {processingPlanId === activePlanId ? (
                      <span className="flex items-center gap-2">
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Обработка...
                      </span>
                    ) : isWebVersion ? (
                      <>📱 Оплатить через Telegram</>
                    ) : (
                      <>⭐ Подписаться за {activePlan.stars} Stars {activePlan.period}</>
                    )}
                  </Button>
                )}
              </div>
            </div>
          );
        })}

        <div className="bg-zinc-100 dark:bg-zinc-800 rounded-2xl p-4 text-center">
          <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
            Оплата через Telegram Stars. Подписка не продлевается автоматически.
            Базовый — <strong>250 Stars на 7 дней</strong>. Про — <strong>500 Stars на 7 дней</strong> или <strong>1300 Stars на 30 дней</strong>.
            Stars можно купить в приложении Telegram.
          </p>
        </div>
      </div>
    </div>
  );
}
