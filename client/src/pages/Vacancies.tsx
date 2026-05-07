import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";

const SCROLL_KEY = "vacancies:scroll";
const FILTERS_KEY = "vacancies:filters";
import { Search, SlidersHorizontal, X, Wifi, ChevronDown, RefreshCw } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { VacancyCard } from "@/components/VacancyCard";
import { CATEGORIES } from "@shared/schema";
import type { Vacancy } from "@shared/schema";

interface VacanciesResponse {
  items: Vacancy[];
  total: number;
}

export default function Vacancies() {
  const [, navigate] = useLocation();

  const urlParams = typeof window !== "undefined"
    ? new URLSearchParams(window.location.search)
    : new URLSearchParams();
  let stored: { category?: string; search?: string; isRemote?: boolean } = {};
  if (typeof window !== "undefined") {
    try { stored = JSON.parse(sessionStorage.getItem(FILTERS_KEY) || "{}"); } catch {}
  }
  const initialCategory = urlParams.get("category") || stored.category || "all";
  const initialSearch = urlParams.get("search") ?? stored.search ?? "";
  const initialRemote = urlParams.has("isRemote")
    ? urlParams.get("isRemote") === "true"
    : !!stored.isRemote;

  const [search, setSearch] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [isRemote, setIsRemote] = useState(initialRemote);
  const [showCategories, setShowCategories] = useState(false);
  const didRestoreScrollRef = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 400);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    try {
      sessionStorage.setItem(FILTERS_KEY, JSON.stringify({
        category: selectedCategory,
        search: debouncedSearch,
        isRemote,
      }));
    } catch {}
  }, [selectedCategory, debouncedSearch, isRemote]);

  const queryString = new URLSearchParams({
    ...(selectedCategory !== "all" ? { category: selectedCategory } : {}),
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    ...(isRemote ? { isRemote: "true" } : {}),
    limit: "30",
  }).toString();

  const { data, isLoading, refetch, isFetching } = useQuery<VacanciesResponse>({
    queryKey: ["/api/vacancies", selectedCategory, debouncedSearch, isRemote],
    queryFn: () => fetch(`/api/vacancies?${queryString}`).then(r => r.json()),
  });

  const vacancies = data?.items || [];
  const total = data?.total || 0;
  const currentSearchParams = new URLSearchParams({
    ...(selectedCategory !== "all" ? { category: selectedCategory } : {}),
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    ...(isRemote ? { isRemote: "true" } : {}),
  }).toString();

  useEffect(() => {
    if (didRestoreScrollRef.current) return;
    if (isLoading) return;
    if (vacancies.length === 0) return;
    const saved = sessionStorage.getItem(SCROLL_KEY);
    if (saved) {
      const y = parseInt(saved, 10);
      if (!Number.isNaN(y)) {
        requestAnimationFrame(() => window.scrollTo(0, y));
      }
    }
    didRestoreScrollRef.current = true;
  }, [isLoading, vacancies.length]);

  const handleVacancyClick = (id: string) => {
    try { sessionStorage.setItem(SCROLL_KEY, String(window.scrollY)); } catch {}
    navigate(`/vacancy/${id}${currentSearchParams ? `?${currentSearchParams}` : ""}`);
  };

  const activeFilters = [
    selectedCategory !== "all" && CATEGORIES.find(c => c.id === selectedCategory)?.label,
    isRemote && "Удалённо",
    debouncedSearch && `"${debouncedSearch}"`,
  ].filter(Boolean);

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 pb-24">
      <div className="sticky top-0 z-30">
        <div className="bg-white dark:bg-zinc-900 border-b border-zinc-100 dark:border-zinc-800 pt-10 pb-3">
          <div className="max-w-lg mx-auto px-4">
          <div className="flex items-center justify-between mb-3">
            <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Вакансии</h1>
            <button
              onClick={() => refetch()}
              disabled={isFetching}
              className="p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              data-testid="btn-refresh-vacancies"
              title="Обновить вакансии"
            >
              <RefreshCw size={18} className={`text-zinc-600 dark:text-zinc-400 ${isFetching ? "animate-spin" : ""}`} />
            </button>
          </div>

          <div className="relative">
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Должность, компания..."
              className="pl-9 h-10 bg-zinc-50 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 rounded-xl text-sm"
              data-testid="input-search-vacancies"
            />
            {search && (
              <button onClick={() => { setSearch(""); setDebouncedSearch(""); }} className="absolute right-3 top-1/2 -translate-y-1/2">
                <X size={15} className="text-zinc-400" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 mt-2.5 overflow-x-auto scrollbar-hide pb-0.5">
            <button
              onClick={() => setShowCategories(!showCategories)}
              className={`flex items-center gap-1.5 px-3 h-8 rounded-full text-xs font-medium border transition-all flex-shrink-0 ${
                showCategories || selectedCategory !== "all"
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700"
              }`}
              data-testid="btn-filter-categories"
            >
              <SlidersHorizontal size={12} />
              Категория
              <ChevronDown size={11} className={`transition-transform ${showCategories ? "rotate-180" : ""}`} />
            </button>

            <button
              onClick={() => setIsRemote(!isRemote)}
              className={`flex items-center gap-1.5 px-3 h-8 rounded-full text-xs font-medium border transition-all flex-shrink-0 ${
                isRemote
                  ? "bg-emerald-500 text-white border-emerald-500"
                  : "bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700"
              }`}
              data-testid="btn-filter-remote"
            >
              <Wifi size={12} />
              Удалённо
            </button>

            {activeFilters.length > 0 && (
              <button
                onClick={() => { setSelectedCategory("all"); setIsRemote(false); setSearch(""); setDebouncedSearch(""); try { sessionStorage.removeItem(SCROLL_KEY); } catch {} }}
                className="flex items-center gap-1 px-3 h-8 rounded-full text-xs font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-500 border border-zinc-200 dark:border-zinc-700 flex-shrink-0"
                data-testid="btn-clear-filters"
              >
                <X size={11} /> Сбросить
              </button>
            )}
          </div>

          {showCategories && (
            <div className="flex gap-2 mt-2 overflow-x-auto scrollbar-hide pb-0.5">
              <button
                onClick={() => { setSelectedCategory("all"); setShowCategories(false); }}
                className={`px-3 h-7 rounded-full text-xs font-medium border transition-all flex-shrink-0 ${
                  selectedCategory === "all"
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700"
                }`}
              >
                Все
              </button>
              {CATEGORIES.map(cat => (
                <button
                  key={cat.id}
                  onClick={() => { setSelectedCategory(cat.id); setShowCategories(false); }}
                  className={`flex items-center gap-1.5 px-3 h-7 rounded-full text-xs font-medium border transition-all flex-shrink-0 ${
                    selectedCategory === cat.id
                      ? "bg-blue-600 text-white border-blue-600"
                      : "bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700"
                  }`}
                  data-testid={`filter-cat-${cat.id}`}
                >
                  {cat.icon} {cat.label}
                </button>
              ))}
            </div>
          )}
          </div>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 pt-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm text-zinc-500 dark:text-zinc-400">
            {isLoading ? "Поиск..." : `Найдено: ${total}`}
          </span>
          {activeFilters.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {activeFilters.map((f, i) => (
                <Badge key={i} variant="secondary" className="text-[10px] h-5 px-2">
                  {f as string}
                </Badge>
              ))}
            </div>
          )}
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {[1,2,3,4].map(i => (
              <div key={i} className="bg-white dark:bg-zinc-800 rounded-2xl p-4 animate-pulse">
                <div className="flex gap-3">
                  <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-700" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 bg-zinc-100 dark:bg-zinc-700 rounded w-3/4" />
                    <div className="h-3 bg-zinc-100 dark:bg-zinc-700 rounded w-1/2" />
                    <div className="h-4 bg-zinc-100 dark:bg-zinc-700 rounded w-1/3" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : vacancies.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="text-5xl mb-4">🔍</div>
            <h3 className="font-semibold text-zinc-800 dark:text-zinc-200 text-lg">Вакансии не найдены</h3>
            <p className="text-zinc-500 dark:text-zinc-400 text-sm mt-2 max-w-[240px]">
              Попробуйте изменить фильтры или поисковый запрос
            </p>
            <Button
              onClick={() => { setSelectedCategory("all"); setIsRemote(false); setSearch(""); setDebouncedSearch(""); try { sessionStorage.removeItem(SCROLL_KEY); } catch {} }}
              variant="outline"
              className="mt-4 text-sm"
              data-testid="btn-reset-filters"
            >
              Сбросить фильтры
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {vacancies.map(v => (
              <VacancyCard
                key={v.id}
                vacancy={v}
                onClick={() => handleVacancyClick(v.id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
