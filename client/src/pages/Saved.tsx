import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Bookmark, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VacancyCard } from "@/components/VacancyCard";
import { Skeleton } from "@/components/ui/skeleton";
import { useTelegramContext } from "@/lib/telegram-context";
import { isAdminTelegramUser } from "@/lib/telegram-context";
import type { Vacancy } from "@shared/schema";

export default function Saved() {
  const { tgUser, dbUser } = useTelegramContext();
  const [, navigate] = useLocation();
  const telegramId = tgUser?.id;

  const { data: saved, isLoading } = useQuery<Vacancy[]>({
    queryKey: [`/api/users/${telegramId}/saved`],
    queryFn: () => fetch(`/api/users/${telegramId}/saved`).then(r => r.json()),
    enabled: !!telegramId,
  });

  const hasPro = isAdminTelegramUser(tgUser, dbUser) || (dbUser && dbUser.planId === "pro");

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 pb-24">
      <div className="bg-white dark:bg-zinc-900 sticky top-0 z-30 border-b border-zinc-100 dark:border-zinc-800 px-4 pt-10 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950 flex items-center justify-center">
            <Bookmark size={18} className="text-blue-600 dark:text-blue-400" />
          </div>
          <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Сохранённые</h1>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 pt-4">
        {!hasPro ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center text-4xl mb-5">
              🔒
            </div>
            <h2 className="font-bold text-zinc-900 dark:text-zinc-100 text-xl">Функция недоступна</h2>
            <p className="text-zinc-500 dark:text-zinc-400 text-sm mt-2 max-w-[260px] leading-relaxed">
              Сохранение вакансий доступно на тарифе <strong>Про</strong> (1300 ⭐ в месяц)
            </p>
            <Button
              onClick={() => navigate("/plans")}
              className="mt-5 bg-gradient-to-r from-purple-500 to-indigo-600 text-white border-0 font-semibold"
              data-testid="btn-upgrade-saved"
            >
              Улучшить тариф
            </Button>
          </div>
        ) : isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map(i => (
              <div key={i} className="bg-white dark:bg-zinc-800 rounded-2xl p-4 animate-pulse">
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
        ) : !saved || saved.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="text-5xl mb-4">🔖</div>
            <h2 className="font-bold text-zinc-800 dark:text-zinc-200 text-lg">Нет сохранённых</h2>
            <p className="text-zinc-500 dark:text-zinc-400 text-sm mt-2 max-w-[240px]">
              Нажмите на закладку на странице вакансии, чтобы сохранить её
            </p>
            <Button
              onClick={() => navigate("/vacancies")}
              variant="outline"
              className="mt-5 text-sm font-semibold flex items-center gap-2"
              data-testid="btn-go-to-vacancies"
            >
              <Search size={15} />
              Искать вакансии
            </Button>
          </div>
        ) : (
          <>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-3">
              Сохранено: {saved.length}
            </p>
            <div className="space-y-3">
              {saved.map(v => (
                <VacancyCard
                  key={v.id}
                  vacancy={v}
                  onClick={() => navigate(`/vacancy/${v.id}`)}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
