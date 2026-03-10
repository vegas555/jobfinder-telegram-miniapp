import { MapPin, Clock, Wifi, Crown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Vacancy } from "@shared/schema";
import { CATEGORIES } from "@shared/schema";

interface VacancyCardProps {
  vacancy: Vacancy;
  onClick?: () => void;
  compact?: boolean;
}

function getCategoryLabel(categoryId: string) {
  return CATEGORIES.find(c => c.id === categoryId)?.label || categoryId;
}

function getCategoryIcon(categoryId: string) {
  return CATEGORIES.find(c => c.id === categoryId)?.icon || "🔧";
}

function timeAgo(date: Date | string | null) {
  if (!date) return "";
  const d = new Date(date);
  const now = new Date();
  const diff = Math.floor((now.getTime() - d.getTime()) / 1000 / 60 / 60);
  if (diff < 1) return "только что";
  if (diff < 24) return `${diff} ч. назад`;
  const days = Math.floor(diff / 24);
  if (days === 1) return "вчера";
  if (days < 7) return `${days} дн. назад`;
  return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

export function VacancyCard({ vacancy, onClick, compact = false }: VacancyCardProps) {
  return (
    <div
      onClick={onClick}
      className={`bg-white dark:bg-zinc-800 rounded-2xl border border-zinc-100 dark:border-zinc-700 hover:border-blue-200 dark:hover:border-blue-700 transition-all cursor-pointer active:scale-[0.98] ${compact ? "p-3.5" : "p-4"}`}
      data-testid={`vacancy-card-${vacancy.id}`}
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-lg flex-shrink-0">
          {getCategoryIcon(vacancy.category)}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 className={`font-semibold text-zinc-900 dark:text-zinc-100 leading-tight line-clamp-2 ${compact ? "text-sm" : "text-[15px]"}`}>
              {vacancy.title}
            </h3>
            {vacancy.isPremium && (
              <Crown size={14} className="text-amber-500 flex-shrink-0 mt-0.5" />
            )}
          </div>
          <p className={`text-zinc-500 dark:text-zinc-400 mt-0.5 ${compact ? "text-xs" : "text-sm"}`}>
            {vacancy.company}
          </p>
          {vacancy.salary && (
            <p className={`font-semibold text-blue-600 dark:text-blue-400 mt-1 ${compact ? "text-sm" : "text-[15px]"}`}>
              {vacancy.salary}
            </p>
          )}
          {!compact && (
            <div className="flex flex-wrap gap-1.5 mt-2.5">
              <span className="inline-flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
                <MapPin size={11} />
                {vacancy.isRemote ? "Удалённо" : vacancy.location}
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
                <Clock size={11} />
                {vacancy.employment}
              </span>
              {vacancy.isRemote && (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <Wifi size={11} />
                  Удалённо
                </span>
              )}
            </div>
          )}
          {!compact && (
            <div className="flex items-center justify-between mt-2.5">
              <Badge variant="secondary" className="text-[10px] h-5 px-2 bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 border-0">
                {getCategoryLabel(vacancy.category)}
              </Badge>
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                {timeAgo(vacancy.postedAt)}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
