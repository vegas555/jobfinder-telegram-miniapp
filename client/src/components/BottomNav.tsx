import { Link, useLocation } from "wouter";
import { Home, Search, Bookmark, User, Star } from "lucide-react";

const navItems = [
  { path: "/", icon: Home, label: "Главная" },
  { path: "/vacancies", icon: Search, label: "Вакансии" },
  { path: "/saved", icon: Bookmark, label: "Сохранённые" },
  { path: "/plans", icon: Star, label: "Тарифы" },
  { path: "/profile", icon: User, label: "Профиль" },
];

export function BottomNav() {
  const [location] = useLocation();

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-white dark:bg-zinc-900 border-t border-zinc-100 dark:border-zinc-800 safe-bottom">
      <div className="flex items-stretch h-16">
        {navItems.map(({ path, icon: Icon, label }) => {
          const isActive = location === path || (path !== "/" && location.startsWith(path));
          return (
            <Link
              key={path}
              href={path}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                isActive
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-zinc-400 dark:text-zinc-500"
              }`}
              data-testid={`nav-${label.toLowerCase()}`}
            >
              <Icon
                size={20}
                strokeWidth={isActive ? 2.5 : 1.8}
                className={isActive ? "text-blue-600 dark:text-blue-400" : "text-zinc-400 dark:text-zinc-500"}
              />
              <span>{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
