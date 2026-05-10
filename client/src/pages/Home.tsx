import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Search, TrendingUp, Briefcase, Crown, ChevronRight, Wifi, Sparkles } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { VacancyCard } from "@/components/VacancyCard";
import { useTelegramContext } from "@/lib/telegram-context";
import { CATEGORIES } from "@shared/schema";
import type { Vacancy } from "@shared/schema";

interface VacanciesResponse {
  items: Vacancy[];
  total: number;
}

export default function Home() {
  const [, navigate] = useLocation();
  const { tgUser, dbUser } = useTelegramContext();
  const [search, setSearch] = useState("");

  const { data: featuredData } = useQuery<VacanciesResponse>({
    queryKey: ["/api/vacancies", { limit: 6 }],
    queryFn: () => fetch("/api/vacancies?limit=6").then(r => r.json()),
  });

  const { data: remoteData } = useQuery<VacanciesResponse>({
    queryKey: ["/api/vacancies", { isRemote: true, limit: 4 }],
    queryFn: () => fetch("/api/vacancies?isRemote=true&limit=4").then(r => r.json()),
  });

  const { data: statsData } = useQuery<{ total: number }>({
    queryKey: ["/api/vacancies", { statsOnly: true }],
    queryFn: () => fetch("/api/vacancies?limit=1").then(r => r.json()).then(d => ({ total: d.total })),
  });

  const featuredVacancies = featuredData?.items || [];
  const remoteVacancies = remoteData?.items || [];
  const total = statsData?.total || featuredData?.total || 0;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (search.trim()) navigate(`/vacancies?search=${encodeURIComponent(search)}`);
  };

  const displayName = tgUser?.first_name || "Пользователь";

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 pb-24">
      <div className="bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 pt-10 pb-10 px-4">
        <div className="max-w-lg mx-auto">
          <div className="flex items-center justify-between mb-6">
            <div>
              <p className="text-blue-200 text-sm font-medium">Добро пожаловать!</p>
              <h1 className="text-white text-2xl font-bold mt-0.5">
                Привет, {displayName} 👋
              </h1>
            </div>
            <div className="w-11 h-11 rounded-full bg-white/20 flex items-center justify-center">
              <span className="text-xl">🤖</span>
            </div>
          </div>

          {dbUser && dbUser.planId !== "free" && (
            <div className="flex items-center gap-2 bg-white/15 rounded-xl px-3 py-2 mb-4 w-fit">
              <Crown size={14} className="text-amber-300" />
              <span className="text-white text-xs font-semibold">
                {dbUser.planId === "basic" ? "Базовый" : "Про"} план
              </span>
            </div>
          )}

          <form onSubmit={handleSearch} className="relative">
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Поиск вакансий..."
              className="pl-10 h-12 bg-white dark:bg-zinc-800 border-0 rounded-xl text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 shadow-lg text-[15px]"
              data-testid="input-search-home"
            />
          </form>

          <div className="flex flex-col gap-3 mt-4">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5 text-blue-100 text-sm">
                <Briefcase size={14} />
                <span><strong className="text-white">{total}+</strong> вакансий</span>
              </div>
              <div className="w-px h-4 bg-blue-400/40" />
              <div className="flex items-center gap-1.5 text-blue-100 text-sm">
                <TrendingUp size={14} />
                <span>Обновляется ежедневно</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-blue-100 text-xs">
              <span>🔍 поиск по более 27 каналам с постепенным добавлением новых</span>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 mt-5">
        <div className="mb-6">
          <h2 className="font-bold text-zinc-900 dark:text-zinc-100 text-[17px] mb-3">Категории</h2>
          <div className="grid grid-cols-2 gap-2">
            {CATEGORIES.slice(0, 6).map(cat => (
              <button
                key={cat.id}
                onClick={() => navigate(`/vacancies?category=${cat.id}`)}
                className="flex items-center gap-2.5 bg-white dark:bg-zinc-800 rounded-xl p-3 border border-zinc-100 dark:border-zinc-700 hover:border-blue-200 dark:hover:border-blue-700 transition-all active:scale-[0.97] text-left"
                data-testid={`category-btn-${cat.id}`}
              >
                <span className="text-xl">{cat.icon}</span>
                <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300 leading-tight">{cat.label}</span>
              </button>
            ))}
          </div>
          <button
            onClick={() => navigate("/vacancies")}
            className="flex items-center justify-center gap-2 w-full mt-2 p-3 text-sm text-blue-600 dark:text-blue-400 font-medium"
            data-testid="btn-all-categories"
          >
            Все категории <ChevronRight size={14} />
          </button>
        </div>

        <div className="bg-gradient-to-br from-purple-600 via-purple-700 to-indigo-800 rounded-2xl p-5 mb-6 text-white overflow-hidden relative">
          <div className="absolute -top-8 -right-8 w-32 h-32 bg-white/10 rounded-full blur-3xl" />
          <div className="relative z-10">
            <div className="flex items-start gap-3 mb-3">
              <div className="bg-purple-500/40 p-2.5 rounded-xl">
                <Sparkles size={20} className="text-yellow-300" />
              </div>
              <div className="flex-1">
                <h3 className="font-bold text-[16px] leading-tight">ИИ-ассистент для карьеры</h3>
                <p className="text-purple-100 text-sm mt-2 leading-snug">
                  Получайте персональные рекомендации по вакансиям, помощь с резюме, подготовкой к собеседованиям и анализом зарплат на рынке
                </p>
                <p className="text-purple-200 text-xs mt-3 font-medium">Только в тарифе ПРО ✨</p>
                {dbUser?.planId === "pro" ? (
                  <Button
                    onClick={() => navigate("/ai")}
                    size="sm"
                    className="mt-3 bg-yellow-400 text-purple-900 hover:bg-yellow-300 font-semibold text-sm h-8"
                    data-testid="btn-open-ai"
                  >
                    Открыть ИИ →
                  </Button>
                ) : (
                  <Button
                    onClick={() => navigate("/plans")}
                    size="sm"
                    className="mt-3 bg-white text-purple-700 hover:bg-purple-50 font-semibold text-sm h-8"
                    data-testid="btn-ai-upgrade"
                  >
                    Выбрать ПРО →
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="mb-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-zinc-900 dark:text-zinc-100 text-[17px]">Свежие вакансии</h2>
            <button
              onClick={() => navigate("/vacancies")}
              className="text-sm text-blue-600 dark:text-blue-400 font-medium flex items-center gap-1"
              data-testid="btn-all-vacancies"
            >
              Все <ChevronRight size={13} />
            </button>
          </div>

          {featuredVacancies.length === 0 ? (
            <div className="space-y-3">
              {[1,2,3].map(i => (
                <div key={i} className="bg-white dark:bg-zinc-800 rounded-2xl p-4 h-24 animate-pulse">
                  <div className="flex gap-3">
                    <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-700" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 bg-zinc-100 dark:bg-zinc-700 rounded w-3/4" />
                      <div className="h-3 bg-zinc-100 dark:bg-zinc-700 rounded w-1/2" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {featuredVacancies.map(v => (
                <VacancyCard
                  key={v.id}
                  vacancy={v}
                  onClick={() => navigate(`/vacancy/${v.id}`)}
                />
              ))}
            </div>
          )}
        </div>

        {remoteVacancies.length > 0 && (
          <div className="mb-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-zinc-900 dark:text-zinc-100 text-[17px] flex items-center gap-2">
                <Wifi size={16} className="text-emerald-500" /> Удалённая работа
              </h2>
              <button
                onClick={() => navigate("/vacancies?isRemote=true")}
                className="text-sm text-blue-600 dark:text-blue-400 font-medium flex items-center gap-1"
              >
                Все <ChevronRight size={13} />
              </button>
            </div>
            <div className="space-y-3">
              {remoteVacancies.map(v => (
                <VacancyCard
                  key={v.id}
                  vacancy={v}
                  compact
                  onClick={() => navigate(`/vacancy/${v.id}`)}
                />
              ))}
            </div>
          </div>
        )}

        {dbUser?.planId === "free" && (
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 rounded-2xl p-4 mb-6 text-white">
            <div className="flex items-start gap-3">
              <Crown size={24} className="text-amber-300 flex-shrink-0" />
              <div className="flex-1">
                <h3 className="font-bold text-[15px]">Откройте полный доступ</h3>
                <p className="text-blue-100 text-sm mt-1">Просматривайте контакты работодателей и получайте уведомления о новых вакансиях</p>
                <Button
                  onClick={() => navigate("/plans")}
                  size="sm"
                  className="mt-3 bg-white text-blue-700 hover:bg-blue-50 font-semibold text-sm h-8"
                  data-testid="btn-upgrade-banner"
                >
                  Выбрать тариф →
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
