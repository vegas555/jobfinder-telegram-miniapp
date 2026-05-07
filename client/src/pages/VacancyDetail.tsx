import { useQuery, useMutation } from "@tanstack/react-query";
import { useParams, useLocation } from "wouter";
import { useState } from "react";
import {
  MapPin, Clock, Briefcase, Star, Crown, ArrowLeft,
  Mail, Send, Wifi, Eye, Bookmark, BookmarkCheck, Share2
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useTelegramContext } from "@/lib/telegram-context";
import { isAdminTelegramUser } from "@/lib/telegram-context";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { CATEGORIES } from "@shared/schema";
import type { Vacancy } from "@shared/schema";
import { useToast } from "@/hooks/use-toast";

function getCategoryLabel(categoryId: string) {
  return CATEGORIES.find(c => c.id === categoryId)?.label || categoryId;
}
function getCategoryIcon(categoryId: string) {
  return CATEGORIES.find(c => c.id === categoryId)?.icon || "🔧";
}

export default function VacancyDetail() {
  const params = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { dbUser, tgUser } = useTelegramContext();
  const { toast } = useToast();

  const telegramId = dbUser?.telegramId || tgUser?.id?.toString();

  const { data: vacancy, isLoading } = useQuery<Vacancy | null>({
    queryKey: [`/api/vacancies/${params.id}`, telegramId],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/vacancies/${params.id}?telegramId=${telegramId || ""}`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!params.id,
  });
  const { data: savedData } = useQuery<{ isSaved: boolean }>({
    queryKey: [`/api/users/${telegramId}/saved/${params.id}`],
    queryFn: async () => (await apiRequest("GET", `/api/users/${telegramId}/saved/${params.id}`)).json(),
    enabled: !!telegramId && !!params.id,
  });

  const isSaved = savedData?.isSaved ?? false;

  const isAdmin = isAdminTelegramUser(tgUser, dbUser);
  const hasValidPaidPlan = !!(dbUser && (dbUser.planId === "basic" || dbUser.planId === "pro") &&
    dbUser.planExpiresAt && new Date(dbUser.planExpiresAt) > new Date());
  const userHasValidSubscription = isAdmin || hasValidPaidPlan;

  // hasContacts: the vacancy has contact info in the DB (server tells us this)
  // hasAccess: user can actually see those contacts (has valid subscription)
  const hasContacts = !!(vacancy as any)?.hasContacts;
  const hasAccess = userHasValidSubscription && hasContacts && !!(vacancy?.contactEmail || vacancy?.contactTelegram);

  const saveMutation = useMutation({
    mutationFn: () => isSaved
      ? apiRequest("DELETE", `/api/users/${telegramId}/saved/${params.id}`)
      : apiRequest("POST", `/api/users/${telegramId}/saved/${params.id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/users/${telegramId}/saved/${params.id}`] });
      queryClient.invalidateQueries({ queryKey: [`/api/users/${telegramId}/saved`] });
      toast({ title: isSaved ? "Убрано из сохранённых" : "Сохранено!", duration: 2000 });
    },
  });
  const [copyingContact, setCopyingContact] = useState<"email" | "telegram" | null>(null);
  const backParams = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
  const backPath = `/vacancies${backParams.toString() ? `?${backParams.toString()}` : ""}`;
  const sourceChannel = vacancy?.sourceChannel ? String(vacancy.sourceChannel) : "";
  const sourceMessageId = vacancy?.sourceMessageId ? String(vacancy.sourceMessageId) : "";
  const sourceMessageUrl = sourceChannel && sourceMessageId
    ? `https://t.me/c/${sourceChannel.replace(/^-100/, "")}/${sourceMessageId}`
    : "";

  if (isLoading) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 pb-24 pt-4">
        <div className="px-4 mb-4">
          <button onClick={() => navigate(-1 as any)} className="flex items-center gap-2 text-zinc-500">
            <ArrowLeft size={20} /> Назад
          </button>
        </div>
        <div className="px-4 space-y-4">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-48 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!vacancy) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center pb-24">
        <div className="text-5xl mb-4">😕</div>
        <h2 className="font-semibold text-zinc-800 dark:text-zinc-200">Вакансия не найдена</h2>
        <Button onClick={() => navigate("/vacancies")} className="mt-4">К вакансиям</Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 pb-32">
      <div className="bg-white dark:bg-zinc-900 sticky top-14 z-30 border-b border-zinc-100 dark:border-zinc-800 px-4 py-3">
        <div className="flex items-center justify-between">
          <button
            onClick={() => navigate(backPath)}
            className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 text-sm font-medium"
            data-testid="btn-back"
          >
            <ArrowLeft size={18} /> Вакансии
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending || !dbUser}
              className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300"
              data-testid="btn-save-vacancy"
            >
              {isSaved ? <BookmarkCheck size={17} className="text-blue-600" /> : <Bookmark size={17} />}
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 pt-4 space-y-4">
        <div className="bg-white dark:bg-zinc-800 rounded-2xl p-5 border border-zinc-100 dark:border-zinc-700">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-2xl flex-shrink-0">
              {getCategoryIcon(vacancy.category)}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-start gap-2">
                <h1 className="font-bold text-zinc-900 dark:text-zinc-100 text-[17px] leading-snug flex-1">
                  {vacancy.title}
                </h1>
                {vacancy.isPremium && (
                  <Crown size={16} className="text-amber-500 flex-shrink-0 mt-0.5" />
                )}
              </div>
              <p className="text-zinc-600 dark:text-zinc-400 text-sm mt-1 font-medium">{vacancy.company}</p>
              {vacancy.salary && (
                <p className="text-blue-600 dark:text-blue-400 font-bold text-lg mt-2">{vacancy.salary}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 mt-4">
            <div className="flex items-center gap-2 bg-zinc-50 dark:bg-zinc-700/50 rounded-xl px-3 py-2.5">
              <MapPin size={14} className="text-zinc-400 flex-shrink-0" />
              <span className="text-xs text-zinc-700 dark:text-zinc-300 font-medium">
                {vacancy.isRemote ? "Удалённо" : vacancy.location}
              </span>
            </div>
            <div className="flex items-center gap-2 bg-zinc-50 dark:bg-zinc-700/50 rounded-xl px-3 py-2.5">
              <Clock size={14} className="text-zinc-400 flex-shrink-0" />
              <span className="text-xs text-zinc-700 dark:text-zinc-300 font-medium">{vacancy.employment}</span>
            </div>
            <div className="flex items-center gap-2 bg-zinc-50 dark:bg-zinc-700/50 rounded-xl px-3 py-2.5">
              <Briefcase size={14} className="text-zinc-400 flex-shrink-0" />
              <span className="text-xs text-zinc-700 dark:text-zinc-300 font-medium">{vacancy.experience}</span>
            </div>
            <div className="flex items-center gap-2 bg-zinc-50 dark:bg-zinc-700/50 rounded-xl px-3 py-2.5">
              <Eye size={14} className="text-zinc-400 flex-shrink-0" />
              <span className="text-xs text-zinc-700 dark:text-zinc-300 font-medium">{vacancy.views} просмотров</span>
            </div>
          </div>

          <div className="flex items-center gap-2 mt-3">
            <Badge variant="secondary" className="bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border-0 text-xs">
              {getCategoryLabel(vacancy.category)}
            </Badge>
            {vacancy.isRemote && (
              <Badge variant="secondary" className="bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-0 text-xs flex items-center gap-1">
                <Wifi size={10} /> Удалённо
              </Badge>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-800 rounded-2xl p-5 border border-zinc-100 dark:border-zinc-700">
          <h2 className="font-bold text-zinc-900 dark:text-zinc-100 text-[15px] mb-3">Описание</h2>
          <p className="text-zinc-700 dark:text-zinc-300 text-sm leading-relaxed">{vacancy.description}</p>
        </div>

        <div className="bg-white dark:bg-zinc-800 rounded-2xl p-5 border border-zinc-100 dark:border-zinc-700">
          <h2 className="font-bold text-zinc-900 dark:text-zinc-100 text-[15px] mb-3">Требования</h2>
          <p className="text-zinc-700 dark:text-zinc-300 text-sm leading-relaxed">{vacancy.requirements}</p>
        </div>

        {hasAccess ? (
          // User has subscription AND vacancy has contacts — show them
          <div className="bg-white dark:bg-zinc-800 rounded-2xl p-5 border border-zinc-100 dark:border-zinc-700">
            <h2 className="font-bold text-zinc-900 dark:text-zinc-100 text-[15px] mb-3">Контакты</h2>
            <div className="space-y-3">
              {vacancy.contactEmail && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCopyingContact("email");
                      navigator.clipboard.writeText(String(vacancy.contactEmail)).then(() => {
                        toast({ title: "Email скопирован!", duration: 2000 });
                      }).catch(() => {
                        toast({ title: "Ошибка копирования", duration: 2000 });
                      }).finally(() => setCopyingContact(null));
                    }}
                    className="w-full flex items-center gap-3 p-3 bg-blue-50 dark:bg-blue-950/30 rounded-xl text-left"
                    data-testid="link-email"
                  >
                    <div className="w-9 h-9 rounded-full bg-blue-600 flex items-center justify-center flex-shrink-0">
                      <Mail size={16} className="text-white" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Email</p>
                      <p className="text-sm font-semibold text-blue-700 dark:text-blue-300">{vacancy.contactEmail}</p>
                    </div>
                  </button>
                  <div className="flex gap-2">
                    <a
                      href={`mailto:${vacancy.contactEmail}`}
                      className="flex-1 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors text-center"
                      data-testid="btn-email-link"
                    >
                      Отправить
                    </a>
                  </div>
                </div>
              )}
              {vacancy.contactTelegram && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCopyingContact("telegram");
                      const handle = (vacancy.contactTelegram || "").replace("@", "");
                      navigator.clipboard.writeText(handle).then(() => {
                        toast({ title: "Telegram скопирован!", duration: 2000 });
                      }).catch(() => {
                        toast({ title: "Ошибка копирования", duration: 2000 });
                      }).finally(() => setCopyingContact(null));
                    }}
                    className="w-full flex items-center gap-3 p-3 bg-sky-50 dark:bg-sky-950/30 rounded-xl text-left"
                    data-testid="link-telegram"
                  >
                    <div className="w-9 h-9 rounded-full bg-sky-500 flex items-center justify-center flex-shrink-0">
                      <Send size={15} className="text-white" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Telegram</p>
                      <p className="text-sm font-semibold text-sky-700 dark:text-sky-300">@{vacancy.contactTelegram.replace("@", "")}</p>
                    </div>
                  </button>
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        const handle = String(vacancy.contactTelegram || "").replace("@", "");
                        if (!handle) {
                          toast({ title: "Контакт недоступен", duration: 2000 });
                          return;
                        }
                        const tgUrl = `https://t.me/${handle}`;
                        if (window.Telegram?.WebApp?.openTelegramLink) {
                          window.Telegram.WebApp.openTelegramLink(tgUrl);
                        } else {
                          window.open(tgUrl, "_blank");
                        }
                      }}
                      className="flex-1 px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors"
                      data-testid="btn-write-contact"
                    >
                      Написать контакту
                    </button>
                    <button
                      onClick={() => {
                        if (!sourceMessageUrl) {
                          toast({ title: "Ссылка на сообщение недоступна", duration: 2000 });
                          return;
                        }
                        if (window.Telegram?.WebApp?.openTelegramLink) {
                          window.Telegram.WebApp.openTelegramLink(sourceMessageUrl);
                        } else {
                          window.open(sourceMessageUrl, "_blank");
                        }
                      }}
                      className="flex-1 px-4 py-2 text-sm font-medium text-white bg-sky-500 hover:bg-sky-600 rounded-lg transition-colors"
                      data-testid="btn-open-message"
                    >
                      Перейти к сообщению
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : hasContacts ? (
          // Vacancy HAS contacts but user has no subscription — show paywall
          <div className="bg-gradient-to-r from-blue-600 to-indigo-700 rounded-2xl p-5 text-white">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                <Star size={18} className="text-amber-300" />
              </div>
              <div>
                <h3 className="font-bold text-[15px]">Контакты скрыты</h3>
                <p className="text-blue-200 text-xs">Доступно на платном тарифе</p>
              </div>
            </div>
            <p className="text-blue-100 text-sm mb-4">
              Оформите подписку от <strong>250 ⭐ в неделю</strong>, чтобы видеть контакты работодателей и получать доступ ко всем вакансиям.
            </p>
            <Button
              onClick={() => navigate("/plans")}
              className="w-full bg-white text-blue-700 hover:bg-blue-50 font-semibold"
              data-testid="btn-upgrade-from-vacancy"
            >
              <Crown size={15} className="mr-2" />
              Выбрать тариф
            </Button>
          </div>
        ) : null /* Vacancy has no contacts at all — show nothing */}
      </div>
    </div>
  );
}
