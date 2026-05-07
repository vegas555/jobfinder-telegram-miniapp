import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  Crown, Star, ChevronRight, Bookmark, Award, Settings, AlertTriangle, CheckCircle,
  Plus, Trash2, Radio, RefreshCw, Hash, Users, TrendingUp, Wallet, ExternalLink,
  Gift, Copy, Share2
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTelegramContext } from "@/lib/telegram-context";
import { isAdminTelegramUser } from "@/lib/telegram-context";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { PLANS } from "@shared/schema";
import type { Subscription, Channel } from "@shared/schema";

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
  const isAdmin = isAdminTelegramUser(tgUser, dbUser);

  const [newChannelId, setNewChannelId] = useState("");
  const [newChannelName, setNewChannelName] = useState("");
  const [newChannelUsername, setNewChannelUsername] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);

  const { data: subscriptions } = useQuery<Subscription[]>({
    queryKey: [`/api/users/${telegramId}/subscriptions`],
    queryFn: () => fetch(`/api/users/${telegramId}/subscriptions`).then(r => r.json()),
    enabled: !!telegramId,
  });

  const { data: referralData } = useQuery<{
    referralCode: string;
    referralLink: string;
    totalReferred: number;
    totalRewarded: number;
  }>({
    queryKey: ["/api/users", telegramId, "referral"],
    queryFn: () => fetch(`/api/users/${telegramId}/referral`).then(r => r.json()),
    enabled: !!telegramId,
  });

  const { data: maintenanceData } = useQuery<{ enabled: boolean; message: string }>({
    queryKey: ["/api/maintenance"],
    queryFn: () => fetch("/api/maintenance").then(r => r.json()),
    enabled: isAdmin,
  });

  const { data: starsRevenue } = useQuery<{ today: number; week: number; month: number; allTime: number; totalTransactions: number }>({
    queryKey: ["/api/admin/stars-revenue", telegramId],
    queryFn: async () => (await apiRequest("GET", `/api/admin/stars-revenue?telegramId=${telegramId}`)).json(),
    enabled: isAdmin && !!telegramId,
    refetchInterval: 60000,
  });

  const { data: botBalance, refetch: refetchBalance, isRefetching: isRefetchingBalance } = useQuery<{ balance: number; transactions: number }>({
    queryKey: ["/api/admin/bot-balance", telegramId],
    queryFn: async () => (await apiRequest("GET", `/api/admin/bot-balance?telegramId=${telegramId}`)).json(),
    enabled: isAdmin && !!telegramId,
  });

  const { data: subscriberStats, refetch: refetchSubscribers } = useQuery<{
    totalUsers: number;
    activeSubscribers: number;
    users: Array<{
      telegramId: string;
      username: string | null;
      firstName: string | null;
      lastName: string | null;
      planId: string | null;
      planExpiresAt: string | null;
      isAdmin: boolean;
      starsSpent: number | null;
      latestSubscription: {
        id: number;
        planId: string;
        starsAmount: number;
        status: string;
        expiresAt: string | null;
      } | null;
      isActiveSubscriber: boolean;
    }>;
  }>({
    queryKey: ["/api/admin/subscribers", telegramId],
    queryFn: async () => (await apiRequest("GET", `/api/admin/subscribers?telegramId=${telegramId}`)).json(),
    enabled: isAdmin && !!telegramId,
    refetchInterval: 60000,
  });

  const { data: pyrogramStatus, refetch: refetchChannels, isRefetching: isRefetchingChannels } = useQuery<{
    running: boolean;
    channels: Channel[];
  }>({
    queryKey: ["/api/pyrogram/status"],
    queryFn: async () => (await apiRequest("GET", `/api/pyrogram/status?telegramId=${telegramId}`)).json(),
    enabled: isAdmin && !!telegramId,
    refetchInterval: 60000,
    staleTime: 30000,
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

  const joinChannels = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/pyrogram/join-channels", {
        telegramId: String(telegramId),
      });
      return res.json() as Promise<{ ok: boolean; tracked?: number; note?: string; channels?: { username: string; name: string }[] }>;
    },
    onSuccess: (data) => {
      if (data.ok) {
        const list = (data.channels ?? []).map(c => `@${c.username}`).join(", ");
        toast({
          title: `📋 Каналов отслеживается: ${data.tracked ?? 0}`,
          description: list ? `${list}\n\nДобавьте @VacaBota_bot в каждый канал вручную` : data.note ?? "",
          duration: 8000,
        });
      }
    },
    onError: () => {
      toast({ title: "Ошибка", description: "Не удалось получить статус каналов", variant: "destructive" });
    },
  });

  const seedChannels = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/pyrogram/seed-channels", {
        telegramId: String(telegramId),
      });
      return res.json();
    },
    onSuccess: () => {
      setTimeout(() => queryClient.invalidateQueries({ queryKey: ["/api/pyrogram/status"] }), 3000);
      toast({ title: "🔄 Добавление каналов...", description: "Популярные каналы добавляются в фоне", duration: 3000 });
    },
    onError: () => {
      toast({ title: "Ошибка", description: "Не удалось добавить каналы", variant: "destructive" });
    },
  });

  const addChannel = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/pyrogram/channels", {
        telegramId: String(telegramId),
        channelId: newChannelId.trim(),
        channelName: newChannelName.trim(),
        channelUsername: newChannelUsername.trim() || null,
        category: "other",
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pyrogram/status"] });
      setNewChannelId("");
      setNewChannelName("");
      setNewChannelUsername("");
      setShowAddForm(false);
      toast({ title: "✅ Канал добавлен", description: "Pyrogram начнёт слушать новый канал", duration: 3000 });
    },
    onError: () => {
      toast({ title: "Ошибка", description: "Не удалось добавить канал", variant: "destructive" });
    },
  });

  const parseServerError = (err: Error): string => {
    try {
      const body = err.message.replace(/^\d+:\s*/, "");
      const parsed = JSON.parse(body);
      return parsed.error ?? err.message;
    } catch {
      return err.message;
    }
  };

  const deleteChannel = useMutation({
    mutationFn: async (channelId: string) => {
      const encoded = encodeURIComponent(channelId);
      const tid = String(telegramId ?? "");
      const res = await apiRequest("DELETE", `/api/pyrogram/channels/${encoded}?telegramId=${tid}`, {
        telegramId: tid,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pyrogram/status"] });
      toast({ title: "Канал удалён", duration: 2000 });
    },
    onError: (err: Error) => {
      toast({ title: "Ошибка удаления", description: parseServerError(err), variant: "destructive" });
    },
  });

  const toggleChannel = useMutation({
    mutationFn: async ({ channelId, isActive }: { channelId: string; isActive: boolean }) => {
      const encoded = encodeURIComponent(channelId);
      const res = await apiRequest("PATCH", `/api/pyrogram/channels/${encoded}`, {
        telegramId: String(telegramId ?? ""),
        isActive,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pyrogram/status"] });
    },
    onError: (err: Error) => {
      toast({ title: "Не удалось изменить статус", description: parseServerError(err), variant: "destructive" });
    },
  });

  const [subTelegramId, setSubTelegramId] = useState("");
  const [subUsername, setSubUsername] = useState("");
  const [subFirstName, setSubFirstName] = useState("");
  const [subLastName, setSubLastName] = useState("");
  const [subPlanId, setSubPlanId] = useState("basic");
  const [subExpiresAt, setSubExpiresAt] = useState("");
  const [subStars, setSubStars] = useState("0");
  const [subscriberFilter, setSubscriberFilter] = useState("");
  const [subscriberPlanFilter, setSubscriberPlanFilter] = useState("all");
  const [selectedSubscriberId, setSelectedSubscriberId] = useState<string | null>(null);
  const [selectedSubscriberHistory, setSelectedSubscriberHistory] = useState<any[] | null>(null);
  const [editingExpiryFor, setEditingExpiryFor] = useState<string | null>(null);
  const [expiryDraft, setExpiryDraft] = useState("");

  const addSubscriber = useMutation({
    mutationFn: async () => apiRequest("POST", "/api/admin/subscribers", {
      telegramId: String(telegramId),
      subscriberTelegramId: subTelegramId,
      username: subUsername || null,
      firstName: subFirstName || null,
      lastName: subLastName || null,
      planId: subPlanId,
      expiresAt: subExpiresAt,
      starsSpent: Number(subStars) || 0,
    }),
    onSuccess: async () => {
      await refetchSubscribers();
      toast({ title: "Подписчик добавлен" });
    },
    onError: () => toast({ title: "Ошибка", description: "Не удалось добавить подписчика", variant: "destructive" }),
  });

  const updateSubscriber = useMutation({
    mutationFn: async ({ telegramId: subId, planId, expiresAt }: { telegramId: string; planId?: string; expiresAt?: string }) =>
      apiRequest("PATCH", `/api/admin/subscribers/${encodeURIComponent(subId)}`, {
        telegramId: String(telegramId),
        planId,
        expiresAt,
      }),
    onSuccess: async () => {
      await refetchSubscribers();
      toast({ title: "Подписка обновлена" });
    },
  });

  const saveExpiry = useMutation({
    mutationFn: async ({ telegramId: subId, expiresAt }: { telegramId: string; expiresAt: string }) =>
      apiRequest("PATCH", `/api/admin/subscribers/${encodeURIComponent(subId)}`, {
        telegramId: String(telegramId),
        expiresAt,
      }),
    onSuccess: async () => {
      await refetchSubscribers();
      setEditingExpiryFor(null);
      toast({ title: "Срок подписки обновлён" });
    },
    onError: () => toast({ title: "Ошибка", description: "Не удалось обновить срок подписки", variant: "destructive" }),
  });

  const deleteSubscriber = useMutation({
    mutationFn: async (subId: string) => apiRequest("DELETE", `/api/admin/subscribers/${encodeURIComponent(subId)}`, { telegramId: String(telegramId) }),
    onSuccess: async () => {
      await refetchSubscribers();
      toast({ title: "Подписчик удалён" });
    },
  });

  const loadHistory = async (telegramIdValue: string) => {
    if (selectedSubscriberId === telegramIdValue) {
      setSelectedSubscriberId(null);
      setSelectedSubscriberHistory(null);
      return;
    }
    const res = await fetch(`/api/admin/subscribers/${encodeURIComponent(telegramIdValue)}/subscriptions?telegramId=${telegramId}`);
    const data = await res.json();
    setSelectedSubscriberId(telegramIdValue);
    setSelectedSubscriberHistory(data.subscriptions || []);
  };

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
  const gradientClass = planColors[planId === "pro_weekly" ? "pro" : planId];
  const planExpiry = dbUser?.planExpiresAt
    ? new Date(dbUser.planExpiresAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })
    : null;

  const displayName = [tgUser?.first_name, tgUser?.last_name].filter(Boolean).join(" ") || "Пользователь";
  const username = tgUser?.username ? `@${tgUser.username}` : null;

  const paidSubs = subscriptions?.filter(s => s.status === "paid") || [];
  const totalStars = paidSubs.reduce((acc, s) => acc + s.starsAmount, 0);
  const channels = pyrogramStatus?.channels || [];
  const activeChannels = channels.filter(c => c.isActive);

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

        {referralData && (
          <div className="bg-white dark:bg-zinc-800 rounded-2xl border border-zinc-100 dark:border-zinc-700 overflow-hidden" data-testid="referral-section">
            <div className="p-4 border-b border-zinc-100 dark:border-zinc-700 flex items-center gap-2">
              <Gift size={16} className="text-purple-500" />
              <h2 className="font-bold text-zinc-900 dark:text-zinc-100 text-sm">Реферальная программа</h2>
            </div>
            <div className="p-4 space-y-3">
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Приглашайте друзей! Когда друг оплатит подписку — вы получите <b className="text-zinc-700 dark:text-zinc-300">2 дня бесплатного доступа</b> к тому же тарифу.
              </p>

              <div className="bg-zinc-50 dark:bg-zinc-900 rounded-xl p-3">
                <p className="text-[11px] text-zinc-400 mb-1.5">Ваша ссылка:</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-xs text-zinc-700 dark:text-zinc-300 truncate bg-zinc-100 dark:bg-zinc-800 rounded-lg px-2.5 py-1.5" data-testid="referral-link">
                    {referralData.referralLink}
                  </code>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 w-8 p-0 flex-shrink-0"
                    data-testid="btn-copy-referral"
                    onClick={() => {
                      navigator.clipboard.writeText(referralData.referralLink);
                      toast({ title: "✅ Ссылка скопирована!", duration: 2000 });
                    }}
                  >
                    <Copy size={14} />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 w-8 p-0 flex-shrink-0"
                    data-testid="btn-share-referral"
                    onClick={() => {
                      const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(referralData.referralLink)}&text=${encodeURIComponent("Ищешь работу? Попробуй VacaBot — умный поиск вакансий в Telegram! 🚀")}`;
                      window.open(shareUrl, "_blank");
                    }}
                  >
                    <Share2 size={14} />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="bg-purple-50 dark:bg-purple-950/30 rounded-xl p-3 text-center">
                  <p className="text-lg font-bold text-purple-700 dark:text-purple-300">{referralData.totalReferred}</p>
                  <p className="text-[11px] text-purple-500 dark:text-purple-400 mt-0.5">Приглашено</p>
                </div>
                <div className="bg-green-50 dark:bg-green-950/30 rounded-xl p-3 text-center">
                  <p className="text-lg font-bold text-green-700 dark:text-green-300">{referralData.totalRewarded}</p>
                  <p className="text-[11px] text-green-500 dark:text-green-400 mt-0.5">Наград получено</p>
                </div>
              </div>
            </div>
          </div>
        )}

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

            <div className="divide-y divide-amber-100 dark:divide-amber-900/40">
              <div className="p-4">
                <button
                  onClick={() => navigate("/admin")}
                  className="w-full flex items-center gap-3 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-xl px-4 py-3 transition-colors text-left"
                  data-testid="btn-add-vacancy"
                >
                  <div className="w-10 h-10 rounded-xl bg-amber-200 dark:bg-amber-800 flex items-center justify-center flex-shrink-0">
                    <Plus size={20} className="text-amber-800 dark:text-amber-200" />
                  </div>
                  <div className="flex-1">
                    <p className="font-semibold text-amber-900 dark:text-amber-100 text-sm">Добавить вакансию</p>
                    <p className="text-xs text-amber-700 dark:text-amber-300 mt-0.5">Разместить вакансию вручную</p>
                  </div>
                  <ChevronRight size={16} className="text-amber-500 flex-shrink-0" />
                </button>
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

              <div className="p-4 space-y-3" data-testid="admin-stars-revenue">
                <div className="flex items-center gap-2 mb-2">
                  <TrendingUp size={15} className="text-amber-600 dark:text-amber-400" />
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm">Доход Stars</span>
                  <span className="ml-auto text-[10px] font-bold bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 rounded-full">
                    {starsRevenue?.totalTransactions ?? 0} оплат
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: "Сегодня", value: starsRevenue?.today ?? 0 },
                    { label: "Неделя", value: starsRevenue?.week ?? 0 },
                    { label: "Месяц", value: starsRevenue?.month ?? 0 },
                    { label: "Всё время", value: starsRevenue?.allTime ?? 0 },
                  ].map(({ label, value }) => (
                    <div key={label} className="bg-amber-50 dark:bg-amber-950/30 rounded-xl px-3 py-2.5 text-center" data-testid={`stars-revenue-${label}`}>
                      <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">{label}</p>
                      <p className="text-lg font-bold text-amber-900 dark:text-amber-100 mt-0.5">
                        ⭐ {value.toLocaleString("ru-RU")}
                      </p>
                    </div>
                  ))}
                </div>

              <div className="p-4 space-y-3" data-testid="admin-subscribers">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm">Подписчики</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Управление тарифами и сроками</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      const res = await fetch(`/api/admin/subscribers/export?telegramId=${telegramId}`);
                      const blob = await res.blob();
                      const url = URL.createObjectURL(blob);
                      window.open(url, "_blank");
                    }}
                    data-testid="btn-export-subscribers"
                  >
                    Выгрузка CSV
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-zinc-50 dark:bg-zinc-900 rounded-xl p-3 text-center">
                    <p className="text-lg font-bold text-zinc-900 dark:text-zinc-100">{subscriberStats?.totalUsers ?? 0}</p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Всего подписчиков</p>
                  </div>
                  <div className="bg-emerald-50 dark:bg-emerald-950/30 rounded-xl p-3 text-center">
                    <p className="text-lg font-bold text-emerald-700 dark:text-emerald-300">{subscriberStats?.activeSubscribers ?? 0}</p>
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400">Активные подписки</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input placeholder="Telegram ID" value={subTelegramId} onChange={e => setSubTelegramId(e.target.value)} data-testid="input-subscriber-telegram-id" />
                  <Select value={subPlanId} onValueChange={setSubPlanId}>
                    <SelectTrigger data-testid="select-subscriber-plan"><SelectValue placeholder="Тариф" /></SelectTrigger>
                    <SelectContent>{["free", "basic", "pro"].map(v => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent>
                  </Select>
                  <Input placeholder="Username" value={subUsername} onChange={e => setSubUsername(e.target.value)} data-testid="input-subscriber-username" />
                  <Input placeholder="Expires at" value={subExpiresAt} onChange={e => setSubExpiresAt(e.target.value)} data-testid="input-subscriber-expires" />
                  <Input placeholder="Имя" value={subFirstName} onChange={e => setSubFirstName(e.target.value)} data-testid="input-subscriber-firstname" />
                  <Input placeholder="Stars" value={subStars} onChange={e => setSubStars(e.target.value)} data-testid="input-subscriber-stars" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input placeholder="Фильтр по имени / ID" value={subscriberFilter} onChange={e => setSubscriberFilter(e.target.value)} data-testid="input-subscriber-filter" />
                  <Select value={subscriberPlanFilter} onValueChange={setSubscriberPlanFilter}>
                    <SelectTrigger data-testid="select-subscriber-plan-filter"><SelectValue placeholder="Все тарифы" /></SelectTrigger>
                    <SelectContent>
                      {["all", "free", "basic", "pro"].map(v => <SelectItem key={v} value={v}>{v}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <Button onClick={() => addSubscriber.mutate()} disabled={addSubscriber.isPending} data-testid="button-add-subscriber">Добавить подписчика</Button>
                <div className="space-y-2 max-h-72 overflow-auto">
                  {(subscriberStats?.users || [])
                    .filter((u) => {
                      const haystack = `${u.telegramId} ${u.username || ""} ${u.firstName || ""} ${u.lastName || ""}`.toLowerCase();
                      const matchesText = !subscriberFilter || haystack.includes(subscriberFilter.toLowerCase());
                      const matchesPlan = subscriberPlanFilter === "all" || (u.latestSubscription?.planId || u.planId || "free") === subscriberPlanFilter;
                      return matchesText && matchesPlan;
                    })
                    .map((u) => (
                    <div key={u.telegramId} className="rounded-xl border border-zinc-100 dark:border-zinc-700 p-3 bg-zinc-50 dark:bg-zinc-900/40" data-testid={`row-subscriber-${u.telegramId}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="font-medium text-zinc-900 dark:text-zinc-100 text-sm">{u.firstName || u.username || u.telegramId}</p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{u.telegramId} • {u.planId || "free"}{u.isActiveSubscriber ? " • active" : ""}</p>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap justify-end">
                          <Select value={u.latestSubscription?.planId || u.planId || "free"} onValueChange={(planId) => updateSubscriber.mutate({ telegramId: u.telegramId, planId })}>
                            <SelectTrigger className="w-24 h-8" data-testid={`select-subscriber-plan-${u.telegramId}`}><SelectValue /></SelectTrigger>
                            <SelectContent>{["free", "basic", "pro"].map(v => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent>
                          </Select>
                          {editingExpiryFor === u.telegramId ? (
                            <>
                              <Input
                                type="datetime-local"
                                className="w-48 h-8"
                                value={expiryDraft}
                                onChange={e => setExpiryDraft(e.target.value)}
                                data-testid={`input-subscriber-expiry-${u.telegramId}`}
                              />
                              <Button
                                size="sm"
                                onClick={() => saveExpiry.mutate({ telegramId: u.telegramId, expiresAt: expiryDraft })}
                                disabled={!expiryDraft || saveExpiry.isPending}
                                data-testid={`button-save-expiry-${u.telegramId}`}
                              >
                                Сохранить
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setEditingExpiryFor(null)}
                                data-testid={`button-cancel-expiry-${u.telegramId}`}
                              >
                                Отмена
                              </Button>
                            </>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setEditingExpiryFor(u.telegramId);
                                const base = u.latestSubscription?.expiresAt || u.planExpiresAt;
                                setExpiryDraft(base ? new Date(base).toISOString().slice(0, 16) : "");
                              }}
                              data-testid={`button-edit-expiry-${u.telegramId}`}
                            >
                              Срок
                            </Button>
                          )}
                          <Button size="sm" variant="outline" onClick={() => loadHistory(u.telegramId)} data-testid={`button-history-subscriber-${u.telegramId}`}>История</Button>
                          <Button size="sm" variant="destructive" onClick={() => deleteSubscriber.mutate(u.telegramId)} data-testid={`button-delete-subscriber-${u.telegramId}`}>Удалить</Button>
                        </div>
                      </div>
                      {selectedSubscriberId === u.telegramId && selectedSubscriberHistory && (
                        <div className="mt-3 rounded-lg bg-white dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-700 p-3">
                          <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">История подписок</p>
                          <div className="space-y-2">
                            {selectedSubscriberHistory.length === 0 ? (
                              <p className="text-xs text-zinc-400">Нет подписок</p>
                            ) : selectedSubscriberHistory.map((s: any) => (
                              <div key={s.id} className="flex items-center justify-between gap-3 text-xs" data-testid={`subscription-row-${s.id}`}>
                                <div>
                                  <p className="font-medium text-zinc-800 dark:text-zinc-200">{s.planId} • {s.status}</p>
                                  <p className="text-zinc-500">{s.expiresAt ? new Date(s.expiresAt).toLocaleString("ru-RU") : "без срока"}</p>
                                </div>
                                <div className="text-right text-zinc-500">
                                  <p>⭐ {s.starsAmount}</p>
                                  <p>ID {s.id}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

                <div className="mt-3 bg-gradient-to-r from-amber-100 to-yellow-100 dark:from-amber-950/60 dark:to-yellow-950/60 rounded-xl p-3" data-testid="bot-balance-section">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Wallet size={14} className="text-amber-700 dark:text-amber-300" />
                      <span className="text-xs font-semibold text-amber-800 dark:text-amber-200">Баланс бота</span>
                    </div>
                    <button
                      onClick={() => refetchBalance()}
                      disabled={isRefetchingBalance}
                      className="text-[10px] text-amber-600 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-200 transition-colors disabled:opacity-50"
                      data-testid="btn-refresh-balance"
                    >
                      <RefreshCw size={12} className={isRefetchingBalance ? "animate-spin" : ""} />
                    </button>
                  </div>
                  <p className="text-2xl font-bold text-amber-900 dark:text-amber-100 text-center mb-2">
                    ⭐ {(botBalance?.balance ?? 0).toLocaleString("ru-RU")} Stars
                  </p>
                  <p className="text-[10px] text-amber-600 dark:text-amber-400 text-center mb-3">
                    {botBalance?.transactions ?? 0} транзакций на балансе бота
                  </p>
                  <a
                    href="https://fragment.com/bot/VacaBota_bot"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 w-full h-10 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 text-white font-semibold text-sm hover:opacity-90 transition-opacity"
                    data-testid="btn-withdraw-stars"
                  >
                    <Wallet size={16} />
                    Вывести через Fragment
                    <ExternalLink size={12} />
                  </a>
                  <p className="text-[10px] text-amber-600/70 dark:text-amber-400/70 text-center mt-2 leading-relaxed">
                    Stars выводятся в TON через Fragment.com. Минимум: 1000 Stars.
                  </p>
                </div>
              </div>

              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Radio size={15} className="text-emerald-600 dark:text-emerald-400" />
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm">Pyrogram — каналы</span>
                    <span className="text-[10px] bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 rounded-full font-bold">
                      {activeChannels.length} активных
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => joinChannels.mutate()}
                      disabled={joinChannels.isPending}
                      className="text-[11px] font-medium px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors disabled:opacity-50"
                      data-testid="btn-join-channels"
                      title="Вступить в каналы"
                    >
                      {joinChannels.isPending ? "..." : "статус"}
                    </button>
                    <button
                      onClick={() => seedChannels.mutate()}
                      disabled={seedChannels.isPending}
                      className="text-[11px] font-medium px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors disabled:opacity-50"
                      data-testid="btn-seed-channels"
                      title="Добавить популярные каналы"
                    >
                      {seedChannels.isPending ? "..." : "+ топ каналы"}
                    </button>
                    <button
                      onClick={() => refetchChannels()}
                      className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors"
                      data-testid="btn-refresh-channels"
                      title="Обновить"
                    >
                      <RefreshCw size={14} className={`text-zinc-400 ${isRefetchingChannels ? "animate-spin" : ""}`} />
                    </button>
                  </div>
                </div>

                {channels.length === 0 ? (
                  <div className="bg-zinc-50 dark:bg-zinc-900/50 rounded-xl p-4 text-center">
                    <Users size={24} className="mx-auto text-zinc-300 dark:text-zinc-600 mb-2" />
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Нет отслеживаемых каналов</p>
                    <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-1">Добавьте каналы Telegram для парсинга вакансий</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {channels.map((ch) => (
                      <div key={ch.channelId} className="flex items-center gap-2 bg-zinc-50 dark:bg-zinc-900/40 rounded-xl px-3 py-2.5" data-testid={`channel-row-${ch.channelId}`}>
                        <div className={`w-2 h-2 rounded-full flex-shrink-0 ${ch.isActive ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-600"}`} />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">{ch.channelName}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            {ch.channelUsername && (
                              <span className="text-[11px] text-zinc-400">@{ch.channelUsername}</span>
                            )}
                            <span className="text-[11px] text-zinc-400 font-mono">{ch.channelId}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <div className="text-right mr-1">
                            {(ch as any).vacancyCount !== undefined ? (
                              <>
                                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                                  {(ch as any).vacancyCount} вак.
                                </p>
                                {(ch.totalSpamFiltered || 0) > 0 && (
                                  <p className="text-[10px] text-red-400">{ch.totalSpamFiltered} спам</p>
                                )}
                              </>
                            ) : (
                              <p className="text-[11px] text-zinc-400 dark:text-zinc-500">нет данных</p>
                            )}
                          </div>
                          <Switch
                            checked={ch.isActive ?? false}
                            onCheckedChange={(val) => toggleChannel.mutate({ channelId: ch.channelId, isActive: val })}
                            data-testid={`switch-channel-${ch.channelId}`}
                          />
                          <button
                            onClick={() => deleteChannel.mutate(ch.channelId)}
                            className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
                            data-testid={`btn-delete-channel-${ch.channelId}`}
                          >
                            <Trash2 size={14} className="text-red-400" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {showAddForm ? (
                  <div className="bg-zinc-50 dark:bg-zinc-900/50 rounded-xl p-3 space-y-2">
                    <Input
                      placeholder="Channel ID (напр. -1001234567890)"
                      value={newChannelId}
                      onChange={e => setNewChannelId(e.target.value)}
                      className="h-9 text-sm"
                      data-testid="input-channel-id"
                    />
                    <Input
                      placeholder="Название канала"
                      value={newChannelName}
                      onChange={e => setNewChannelName(e.target.value)}
                      className="h-9 text-sm"
                      data-testid="input-channel-name"
                    />
                    <Input
                      placeholder="Username без @ (необязательно)"
                      value={newChannelUsername}
                      onChange={e => setNewChannelUsername(e.target.value)}
                      className="h-9 text-sm"
                      data-testid="input-channel-username"
                    />
                    <div className="flex gap-2">
                      <Button
                        onClick={() => addChannel.mutate()}
                        disabled={!newChannelId.trim() || !newChannelName.trim() || addChannel.isPending}
                        className="flex-1 h-9 text-sm"
                        data-testid="btn-confirm-add-channel"
                      >
                        {addChannel.isPending ? "Добавление..." : "Добавить"}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => { setShowAddForm(false); setNewChannelId(""); setNewChannelName(""); setNewChannelUsername(""); }}
                        className="h-9 text-sm px-3"
                        data-testid="btn-cancel-add-channel"
                      >
                        Отмена
                      </Button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setShowAddForm(true)}
                    className="flex items-center gap-2 w-full px-3 py-2.5 rounded-xl border-2 border-dashed border-zinc-200 dark:border-zinc-700 hover:border-emerald-300 dark:hover:border-emerald-700 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 transition-colors text-zinc-500 dark:text-zinc-400 hover:text-emerald-600 dark:hover:text-emerald-400"
                    data-testid="btn-add-channel"
                  >
                    <Plus size={16} />
                    <span className="text-sm font-medium">Добавить канал</span>
                  </button>
                )}

                <div className="bg-blue-50 dark:bg-blue-950/30 rounded-xl p-3">
                  <div className="flex items-start gap-2">
                    <Hash size={13} className="text-blue-500 mt-0.5 flex-shrink-0" />
                    <p className="text-[11px] text-blue-700 dark:text-blue-300 leading-relaxed">
                      Чтобы получить Channel ID: перешлите любое сообщение из канала боту @userinfobot — он покажет ID вида <span className="font-mono">-100XXXXXXXXXX</span>. Добавьте аккаунт Pyrogram в канал как участника (не обязательно администратором).
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
