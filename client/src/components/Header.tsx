import logoImage from "@assets/Лого-1_1776499756584.png";

export function Header() {
  const BOT_URL = "https://t.me/VacaBota_bot";
  
  return (
    <div className="bg-white dark:bg-zinc-900 border-b border-zinc-100 dark:border-zinc-800 px-4 py-3 sticky top-0 z-40">
      <div className="max-w-lg mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2">
          <img 
            src={logoImage} 
            alt="VacaBot" 
            className="h-8 w-8 rounded-lg object-cover"
          />
          <span className="font-bold text-zinc-900 dark:text-zinc-100">VacaBot</span>
        </div>
        <a
          href={BOT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="px-3 py-1.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors"
          data-testid="btn-tg-bot"
        >
          TG Bot
        </a>
      </div>
    </div>
  );
}
