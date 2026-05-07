import { storage } from "./storage";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const API_BASE = `https://api.telegram.org/bot${BOT_TOKEN}`;

interface TelegramChat {
  id: number;
  title: string;
  username?: string;
  type: string;
}

const POPULAR_CHANNELS: Array<{ username: string; category: string }> = [
  { username: "Itjobonline", category: "it" },
  { username: "rueventjob4at", category: "other" },
  { username: "worknomer1", category: "other" },
  { username: "onlinerabota07", category: "other" },
  { username: "rabota_esttt", category: "other" },
  { username: "udalenka_chatik", category: "other" },
  { username: "SmmVakancii", category: "marketing" },
  { username: "marketing_jobs", category: "marketing" },
  { username: "design_vacancy", category: "design" },
  { username: "remote_jobs_ru", category: "other" },
  { username: "jobinit", category: "other" },
  { username: "java_jobs_ru", category: "it" },
  { username: "backend_jobs", category: "it" },
  { username: "python_jobs_ru", category: "it" },
  { username: "it_jobs_ru", category: "it" },
  { username: "devjobsru", category: "it" },
  { username: "junior_jobs", category: "it" },
  { username: "golang_jobs_ru", category: "it" },
  { username: "react_jobs_ru", category: "it" },
  { username: "nodejs_jobs_ru", category: "it" },
  { username: "ml_jobs_ru", category: "it" },
  { username: "vacancy_pro", category: "other" },
  { username: "ydalenna800", category: "other" },
  { username: "rabota_chatt", category: "other" },
  { username: "zakazyivakansii", category: "other" },
  { username: "jobospherechat", category: "other" },
  { username: "arrowIt", category: "other" },
  { username: "wolf_vakansii", category: "other" },
  { username: "ux_jobs_ru", category: "design" },
];

async function resolveChannel(username: string): Promise<TelegramChat | null> {
  try {
    const res = await fetch(`${API_BASE}/getChat?chat_id=@${username}`);
    const data = await res.json() as { ok: boolean; result?: TelegramChat };
    if (data.ok && data.result) return data.result;
  } catch {}
  return null;
}

export async function seedPopularChannels(): Promise<void> {
  if (!BOT_TOKEN) {
    console.log("[SeedChannels] No bot token, skipping");
    return;
  }

  const existing = await storage.getAllChannels();
  const existingIds = new Set(existing.map(c => c.channelId));

  let added = 0;
  const failed: string[] = [];

  for (const entry of POPULAR_CHANNELS) {
    try {
      const chat = await resolveChannel(entry.username);
      if (!chat) { failed.push(entry.username); continue; }

      const channelId = String(chat.id);
      if (existingIds.has(channelId)) continue;

      await storage.createChannel({
        channelId,
        channelName: chat.title,
        channelUsername: chat.username || entry.username,
        category: entry.category,
        isActive: true,
        lastParsedMessageId: 0,
      });

      existingIds.add(channelId);
      added++;
      console.log(`[SeedChannels] ✓ @${entry.username} → "${chat.title}" (${channelId})`);
    } catch {
      failed.push(entry.username);
    }
  }

  if (added > 0 || failed.length > 0) {
    console.log(`[SeedChannels] Done: ${added} added${failed.length ? `, ${failed.length} not found` : ""}`);
  }
}
