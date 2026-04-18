import { storage } from "./storage";
import { PLANS } from "@shared/schema";
import { isMaintenanceEnabled, MAINTENANCE_MESSAGE } from "./maintenance";
import type { Vacancy } from "@shared/schema";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const API_BASE = `https://api.telegram.org/bot${BOT_TOKEN}`;

function escapeHtml(value: unknown): string {
  if (value == null) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getAppUrl(): string {
  // Explicit override for deployed app URL
  if (process.env.WEBAPP_URL) return process.env.WEBAPP_URL;
  // Pick the first non-dev domain (production), or fall back to first available
  const domains = (process.env.REPLIT_DOMAINS || "localhost:5000")
    .split(",")
    .map(d => d.trim())
    .filter(Boolean);
  const prodDomain = domains.find(d => !d.includes("picard.replit.dev") && !d.includes("localhost")) || domains[0];
  return `https://${prodDomain || "localhost:5000"}`;
}

async function telegramApi(method: string, params: Record<string, any> = {}): Promise<any> {
  if (!BOT_TOKEN) {
    console.warn("[Bot] TELEGRAM_BOT_TOKEN not set, skipping API call:", method);
    return { ok: false, description: "No token" };
  }
  try {
    const response = await fetch(`${API_BASE}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    const data = await response.json();
    if (!data.ok) {
      console.error(`[Bot] Telegram API error (${method}):`, data.description);
    }
    return data;
  } catch (e) {
    console.error(`[Bot] Network error on ${method}:`, e);
    return { ok: false };
  }
}

export async function setupWebhook(): Promise<void> {
  const domains = (process.env.REPLIT_DOMAINS || "").split(",").map(d => d.trim()).filter(Boolean);
  const currentDomain = domains[0];
  if (!currentDomain || !BOT_TOKEN) {
    console.log("[Bot] Webhook setup skipped (no domain or token)");
    return;
  }

  const webhookUrl = `https://${currentDomain}/api/webhook/telegram`;
  const appUrl = getAppUrl();

  const result = await telegramApi("setWebhook", {
    url: webhookUrl,
    allowed_updates: ["message", "callback_query", "pre_checkout_query", "channel_post"],
    drop_pending_updates: false,
  });
  if (result.ok) {
    console.log(`[Bot] ✓ Webhook: ${webhookUrl}`);
  } else {
    console.error(`[Bot] Webhook setup failed: ${result.description}`);
  }

  await telegramApi("setMyCommands", {
    commands: [
      { command: "start", description: "Открыть главное меню" },
      { command: "vacancies", description: "Последние вакансии" },
      { command: "search", description: "Поиск вакансий по ключевым словам" },
      { command: "plans", description: "Тарифы и подписки" },
      { command: "profile", description: "Мой профиль" },
      { command: "referral", description: "Реферальная программа" },
      { command: "help", description: "Справка" },
    ],
  });

  await telegramApi("setChatMenuButton", {
    menu_button: {
      type: "web_app",
      text: "🔍 VacaBot",
      web_app: { url: appUrl },
    },
  });

  console.log(`[Bot] ✓ Mini App URL: ${appUrl}`);
  console.log("[Bot] ✓ Commands and menu button set");
  if (process.env.WEBAPP_URL) {
    console.log("[Bot] ✓ Using WEBAPP_URL env override for Mini App");
  } else if (appUrl.includes("picard.replit.dev")) {
    console.warn("[Bot] ⚠ Mini App using dev URL — set WEBAPP_URL secret to your deployed domain for 24/7 access");
  }
}

async function sendMessage(
  chatId: string | number,
  text: string,
  extra: Record<string, any> = {}
): Promise<any> {
  return telegramApi("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    ...extra,
  });
}

export async function createInvoiceLink(planId: string, subscriptionId: number): Promise<string | null> {
  const plan = PLANS[planId as keyof typeof PLANS];
  if (!plan || plan.id === "free") return null;

  const result = await telegramApi("createInvoiceLink", {
    title: `VacaBot — ${plan.name}`,
    description: `Подписка на тариф «${plan.name}» (${plan.period})`,
    payload: `sub_${subscriptionId}_${planId}`,
    currency: "XTR",
    prices: [{ label: plan.name, amount: (plan as any).stars }],
  });

  return result.ok ? result.result : null;
}

function miniAppButton(text: string, path = "") {
  return {
    inline_keyboard: [[
      {
        text,
        web_app: { url: `${getAppUrl()}${path}` },
      }
    ]]
  };
}

function inlineButtons(rows: Array<Array<{ text: string; callback_data?: string; url?: string; web_app?: any }>>) {
  return { inline_keyboard: rows };
}

function formatVacancy(v: Vacancy): string {
  const salary = v.salary ? `\n💰 <b>Зарплата:</b> ${escapeHtml(v.salary)}` : "";
  const location = `\n📍 <b>Локация:</b> ${escapeHtml(v.location)}${v.isRemote ? " (удалённо)" : ""}`;
  const exp = `\n⏱ <b>Опыт:</b> ${escapeHtml(v.experience)}`;
  return `<b>${escapeHtml(v.title)}</b>\n🏢 ${escapeHtml(v.company)}${salary}${location}${exp}`;
}

async function handleStartCommand(chatId: number, userId: number, firstName: string, args?: string): Promise<void> {
  if (args?.startsWith("vacancy_")) {
    const vacancyId = parseInt(args.replace("vacancy_", ""));
    if (!isNaN(vacancyId)) {
      await sendMessage(chatId, "🔍 Открываю вакансию...", {
        reply_markup: miniAppButton("Открыть вакансию", `/vacancy/${vacancyId}`),
      });
      return;
    }
  }

  if (args?.startsWith("ref_")) {
    await handleReferralStart(chatId, userId, firstName, args);
    return;
  }

  const user = await storage.getUserByTelegramId(String(userId));
  const planName = user?.planId && user.planId !== "free"
    ? PLANS[user.planId as keyof typeof PLANS]?.name || "Бесплатный"
    : "Бесплатный";

  const referralCode = user ? await storage.generateReferralCode(user.id) : null;
  const referralLink = referralCode ? `https://t.me/VacaBota_bot?start=${referralCode}` : "";

  const text = `👋 Привет, <b>${escapeHtml(firstName)}</b>!

🤖 <b>VacaBot</b> — умный поиск вакансий в Telegram.

Я собираю актуальные вакансии из тематических каналов, фильтрую спам и предоставляю лучшие предложения.

📋 <b>Ваш тариф:</b> ${escapeHtml(planName)}

🔹 <b>Что умею:</b>
• Поиск и фильтрация вакансий по категориям
• Контакты работодателей (на платных тарифах)
• Сохранение понравившихся вакансий
• Уведомления о новых вакансиях (Pro)

🎁 <b>Реферальная программа:</b>
Приглашайте друзей и получайте 2 дня бесплатного доступа к тарифу, когда они оплатят подписку!
/referral — ваша реферальная ссылка

Нажмите кнопку ниже, чтобы открыть приложение 👇`;

  await sendMessage(chatId, text, {
    reply_markup: miniAppButton("🔍 Открыть VacaBot"),
  });
}

async function handleReferralStart(chatId: number, userId: number, firstName: string, referralCode: string): Promise<void> {
  const referrer = await storage.getUserByReferralCode(referralCode);

  if (!referrer || referrer.telegramId === String(userId)) {
    const user = await storage.getUserByTelegramId(String(userId));
    if (!user) {
      await storage.createUser({
        telegramId: String(userId),
        firstName,
      });
    }
    await handleStartCommand(chatId, userId, firstName);
    return;
  }

  let user = await storage.getUserByTelegramId(String(userId));
  if (!user) {
    user = await storage.createUser({
      telegramId: String(userId),
      firstName,
      referredBy: referrer.telegramId,
    });
    console.log(`[Referral] New user ${userId} referred by ${referrer.telegramId} (@${referrer.username})`);
  } else if (!user.referredBy) {
    await storage.setReferredBy(String(userId), referrer.telegramId);
    console.log(`[Referral] Existing user ${userId} linked to referrer ${referrer.telegramId}`);
  }

  const planName = user.planId && user.planId !== "free"
    ? PLANS[user.planId as keyof typeof PLANS]?.name || "Бесплатный"
    : "Бесплатный";

  const text = `👋 Привет, <b>${escapeHtml(firstName)}</b>!

🤖 <b>VacaBot</b> — умный поиск вакансий в Telegram.

Вас пригласил(а) <b>${escapeHtml(referrer.firstName || referrer.username || "пользователь")}</b>!
Когда вы оплатите любой тариф, ваш друг получит 2 дня бесплатного доступа 🎁

📋 <b>Ваш тариф:</b> ${escapeHtml(planName)}

Нажмите кнопку ниже, чтобы открыть приложение 👇`;

  await sendMessage(chatId, text, {
    reply_markup: miniAppButton("🔍 Открыть VacaBot"),
  });
}

async function handleReferralCommand(chatId: number, userId: number): Promise<void> {
  const user = await storage.getUserByTelegramId(String(userId));
  if (!user) {
    await sendMessage(chatId, "❌ Профиль не найден. Откройте приложение для регистрации.", {
      reply_markup: miniAppButton("📱 Открыть VacaBot"),
    });
    return;
  }

  const referralCode = await storage.generateReferralCode(user.id);
  const referralLink = `https://t.me/VacaBota_bot?start=${referralCode}`;
  const stats = await storage.getReferralStats(user.id);

  const text = `🎁 <b>Реферальная программа</b>

📎 <b>Ваша ссылка:</b>
<code>${escapeHtml(referralLink)}</code>

📊 <b>Статистика:</b>
👥 Приглашено друзей: <b>${stats.totalReferred}</b>
🎉 Получено наград: <b>${stats.totalRewarded}</b>

<b>Как это работает:</b>
1. Отправьте ссылку другу
2. Друг переходит и начинает пользоваться ботом
3. Когда друг оплатит любой тариф — вы получите <b>2 дня бесплатного доступа</b> к тому же тарифу!

Поделитесь ссылкой прямо сейчас 👇`;

  await sendMessage(chatId, text, {
    reply_markup: inlineButtons([[
      { text: "📤 Поделиться ссылкой", url: `https://t.me/share/url?url=${encodeURIComponent(referralLink)}&text=${encodeURIComponent("Ищешь работу? Попробуй VacaBot — умный поиск вакансий в Telegram! 🚀")}` }
    ]]),
  });
}

async function handleHelpCommand(chatId: number): Promise<void> {
  const text = `📖 <b>Команды VacaBot:</b>

/start — Открыть главное меню
/vacancies — Последние вакансии
/search [запрос] — Поиск по ключевым словам
/plans — Тарифы и подписки  
/profile — Мой профиль и тариф
/help — Эта справка

💡 <b>Поиск:</b> просто напишите любой текст, например:
<i>Retention Manager</i> или <i>Python разработчик</i>

<b>Тарифы:</b>
⚪ <b>Бесплатный</b> — 3 вакансии в день
🔵 <b>Базовый</b> — 250 ⭐ в неделю, безлимит + контакты
🟣 <b>Про</b> — 800 ⭐ в месяц, всё включено + уведомления

Для полного функционала откройте Mini App:`;

  await sendMessage(chatId, text, {
    reply_markup: miniAppButton("🚀 Открыть приложение"),
  });
}

async function handleVacanciesCommand(chatId: number, userId: number, query?: string): Promise<void> {
  const vacancies = await storage.getVacancies({ limit: 5, search: query });
  const user = await storage.getUserByTelegramId(String(userId));
  const hasPaid = user && (user.planId === "basic" || user.planId === "pro") &&
    user.planExpiresAt && new Date(user.planExpiresAt) > new Date();

  if (!vacancies.length) {
    const noResultMsg = query
      ? `😕 По запросу «<b>${escapeHtml(query)}</b>» ничего не найдено.\n\nПопробуйте другой запрос или откройте все вакансии:`
      : "😕 Вакансии пока не найдены. Попробуйте позже.";
    await sendMessage(chatId, noResultMsg, {
      reply_markup: miniAppButton("📋 Все вакансии", "/vacancies"),
    });
    return;
  }

  const header = query
    ? `🔍 <b>Результаты поиска «${escapeHtml(query)}»</b> — найдено ${vacancies.length}:`
    : `📋 <b>Последние вакансии (${vacancies.length}):</b>`;

  await sendMessage(chatId, `${header}\n\nДля просмотра полного списка откройте приложение 👇`, {
    reply_markup: miniAppButton("📋 Все вакансии", query ? `/vacancies?search=${encodeURIComponent(query)}` : "/vacancies"),
  });

  for (const v of vacancies) {
    const text = formatVacancy(v);
    const buttons: Array<Array<any>> = [[
      { text: "📄 Подробнее", web_app: { url: `${getAppUrl()}/vacancy/${v.id}` } }
    ]];

    if (!hasPaid && (v.contactEmail || v.contactTelegram)) {
      buttons.push([{ text: "🔒 Контакты доступны на платном тарифе", callback_data: "upsell_contacts" }]);
    }

    await sendMessage(chatId, text, { reply_markup: inlineButtons(buttons) });
  }
}

async function handleSearchText(chatId: number, userId: number, query: string): Promise<void> {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < 2) {
    await sendMessage(chatId, "🔍 Введите поисковый запрос (минимум 2 символа).\n\nНапример: <i>Python разработчик</i> или <i>Retention Manager</i>", {
      reply_markup: miniAppButton("📋 Все вакансии", "/vacancies"),
    });
    return;
  }

  await sendMessage(chatId, `🔍 Ищу вакансии по запросу «<b>${escapeHtml(trimmed)}</b>»...`);
  await handleVacanciesCommand(chatId, userId, trimmed);
}

async function handlePlansCommand(chatId: number, userId: number): Promise<void> {
  const user = await storage.getUserByTelegramId(String(userId));
  const currentPlan = user?.planId || "free";
  const isExpired = user?.planExpiresAt ? new Date(user.planExpiresAt) < new Date() : true;
  const currentPlanName = currentPlan !== "free" && !isExpired
    ? PLANS[currentPlan as keyof typeof PLANS]?.name
    : "Бесплатный";

  const text = `⭐ <b>Тарифы VacaBot</b>

Ваш тариф: <b>${escapeHtml(currentPlanName)}</b>

⚪ <b>Бесплатный</b> — 0 Stars
  • 3 вакансии в день
  • Без контактных данных

🔵 <b>Базовый</b> — 250 ⭐ в неделю
  • Безлимитный просмотр
  • Контакты работодателей
  • Расширенный поиск

🟣 <b>Про</b> — 800 ⭐ в месяц
  • Всё из Базового
  • Уведомления о новых вакансиях
  • Сохранение вакансий
  • Приоритетная поддержка

Оформить подписку можно в приложении 👇`;

  await sendMessage(chatId, text, {
    reply_markup: miniAppButton("💳 Выбрать тариф", "/plans"),
  });
}

async function handleProfileCommand(chatId: number, userId: number, firstName: string): Promise<void> {
  const user = await storage.getUserByTelegramId(String(userId));

  if (!user) {
    await sendMessage(chatId, "❌ Профиль не найден. Откройте приложение для регистрации.", {
      reply_markup: miniAppButton("📱 Открыть VacaBot"),
    });
    return;
  }

  const planId = user.planId || "free";
  const isExpired = user.planExpiresAt ? new Date(user.planExpiresAt) < new Date() : true;
  const hasActivePlan = planId !== "free" && !isExpired;
  const planName = hasActivePlan
    ? PLANS[planId as keyof typeof PLANS]?.name || "Бесплатный"
    : "Бесплатный";

  const expiryText = hasActivePlan && user.planExpiresAt
    ? `\n📅 Активен до: <b>${new Date(user.planExpiresAt).toLocaleDateString("ru-RU")}</b>`
    : "";

  const adminBadge = user.isAdmin ? "\n👑 <b>Администратор</b>" : "";

  const text = `👤 <b>Ваш профиль</b>

🆔 ID: <code>${escapeHtml(user.telegramId)}</code>
📛 Имя: <b>${escapeHtml(user.firstName || firstName)} ${escapeHtml(user.lastName || "")}</b>
${user.username ? `🔗 Username: @${escapeHtml(user.username)}` : ""}
📦 Тариф: <b>${escapeHtml(planName)}</b>${expiryText}${adminBadge}

💎 Stars потрачено: <b>${user.starsSpent || 0}</b>`;

  await sendMessage(chatId, text.trim(), {
    reply_markup: miniAppButton("👤 Открыть профиль", "/profile"),
  });
}

async function handlePreCheckoutQuery(queryId: string): Promise<void> {
  await telegramApi("answerPreCheckoutQuery", {
    pre_checkout_query_id: queryId,
    ok: true,
  });
  console.log(`[Bot] Pre-checkout approved: ${queryId}`);
}

async function handleSuccessfulPayment(
  chatId: number,
  userId: number,
  payment: any
): Promise<void> {
  const payload: string = payment.invoice_payload || "";
  const match = payload.match(/^sub_(\d+)_(\w+)$/);

  if (!match) {
    console.error("[Bot] Unknown payment payload:", payload);
    return;
  }

  const [, subscriptionId, planId] = match;
  const plan = PLANS[planId as keyof typeof PLANS];
  if (!plan || plan.id === "free") return;

  const durationDays = (plan as any).durationDays || 30;
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + durationDays);

  const userPlanId = planId === "pro_weekly" ? "pro" : planId;

  try {
    await storage.updateSubscriptionStatus(parseInt(subscriptionId), "paid", payment.telegram_payment_charge_id);
    await storage.updateUser(String(userId), {
      planId: userPlanId,
      planExpiresAt: expiresAt,
      starsSpent: (await storage.getUserByTelegramId(String(userId)))!.starsSpent! + payment.total_amount,
    });

    const planName = plan.name;
    const expDate = expiresAt.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });

    await sendMessage(chatId,
      `🎉 <b>Подписка оформлена!</b>\n\n` +
      `✅ Тариф <b>${escapeHtml(planName)}</b> активирован\n` +
      `📅 Активен до <b>${escapeHtml(expDate)}</b>\n` +
      `⭐ Оплачено: <b>${payment.total_amount} Stars</b>\n\n` +
      `Спасибо, что выбрали VacaBot! 🚀`, {
        reply_markup: miniAppButton("📱 Открыть приложение"),
      }
    );

    console.log(`[Bot] ✓ Payment confirmed for user ${userId}, plan ${planId}`);

    const paidUser = await storage.getUserByTelegramId(String(userId));
    if (paidUser?.referredBy) {
      try {
        const referrer = await storage.getUserByTelegramId(paidUser.referredBy);
        if (referrer) {
          const existingStats = await storage.getReferralStats(referrer.id);
          const alreadyRewarded = existingStats.referrals.some(
            r => r.referredUserId === paidUser.id && r.status === "rewarded"
          );
          if (alreadyRewarded) {
            console.log(`[Referral] Skipping duplicate reward for referrer ${referrer.telegramId} from user ${userId}`);
          } else {
            const rewardDays = 2;
            const now = new Date();
            const planTiers: Record<string, number> = { free: 0, basic: 1, pro: 2, pro_weekly: 2 };
            const referrerTier = planTiers[referrer.planId || "free"] ?? 0;
            const rewardTier = planTiers[planId] ?? 0;

            const effectivePlanId = planId === "pro_weekly" ? "pro" : planId;
            const rewardPlanId = rewardTier >= referrerTier ? effectivePlanId : (referrer.planId || effectivePlanId);

            let referrerExpiry: Date;
            if (referrer.planExpiresAt && referrer.planExpiresAt > now) {
              referrerExpiry = new Date(referrer.planExpiresAt);
            } else {
              referrerExpiry = new Date(now);
            }
            referrerExpiry.setDate(referrerExpiry.getDate() + rewardDays);

            const updateData: Record<string, any> = { planExpiresAt: referrerExpiry };
            if (rewardTier >= referrerTier) {
              updateData.planId = rewardPlanId;
            }
            await storage.updateUser(referrer.telegramId, updateData);
            await storage.createReferralReward(referrer.id, paidUser.id, planId);

            const rewardPlanName = PLANS[rewardPlanId as keyof typeof PLANS]?.name || planId;
            await sendMessage(Number(referrer.telegramId),
              `🎁 <b>Реферальная награда!</b>\n\n` +
              `Ваш друг <b>${escapeHtml(paidUser.firstName || "пользователь")}</b> оплатил подписку.\n` +
              `Вам начислено <b>${rewardDays} дня</b> тарифа <b>${escapeHtml(rewardPlanName)}</b>!\n\n` +
              `📅 Активен до <b>${escapeHtml(referrerExpiry.toLocaleDateString("ru-RU", { day: "numeric", month: "long" }))}</b>`, {
                reply_markup: miniAppButton("📱 Открыть VacaBot"),
              }
            );
            console.log(`[Referral] Reward: ${referrer.telegramId} gets ${rewardDays} days of ${rewardPlanId} from user ${userId}`);
          }
        }
      } catch (refErr) {
        console.error("[Referral] Error processing reward:", refErr);
      }
    }
  } catch (e) {
    console.error("[Bot] Payment confirmation error:", e);
    await sendMessage(chatId, "⚠️ Оплата получена, но произошла ошибка при активации. Напишите в поддержку.");
  }
}

async function handleCallbackQuery(queryId: string, chatId: number, data: string): Promise<void> {
  if (data === "upsell_contacts") {
    await telegramApi("answerCallbackQuery", {
      callback_query_id: queryId,
      text: "Контакты доступны на тарифах Базовый и Про 🔒",
      show_alert: true,
    });
  } else {
    await telegramApi("answerCallbackQuery", { callback_query_id: queryId });
  }
}

export async function getBotStarBalance(): Promise<{ balance: number; transactions: number }> {
  const result = await telegramApi("getStarTransactions", { limit: 100 });
  if (!result.ok) return { balance: 0, transactions: 0 };
  const txns = result.result?.transactions || [];
  let balance = 0;
  for (const t of txns) {
    balance += t.amount;
  }
  return { balance, transactions: txns.length };
}

export async function notifyProUsers(vacancy: Vacancy): Promise<void> {
  try {
    const proUsers = await storage.getProUsers();
    if (!proUsers.length) return;

    const text = `🆕 <b>Новая вакансия!</b>\n\n${formatVacancy(vacancy)}`;

    for (const user of proUsers) {
      try {
        await sendMessage(user.telegramId, text, {
          reply_markup: inlineButtons([[
            { text: "📄 Открыть вакансию", web_app: { url: `${getAppUrl()}/vacancy/${vacancy.id}` } }
          ]]),
        });
      } catch (e) {
        console.warn(`[Bot] Could not notify user ${user.telegramId}:`, e);
      }
    }

    console.log(`[Bot] Notified ${proUsers.length} Pro users about vacancy #${vacancy.id}`);
  } catch (e) {
    console.error("[Bot] notifyProUsers error:", e);
  }
}

export async function handleBotUpdate(update: any): Promise<void> {
  try {
    if (update.pre_checkout_query) {
      await handlePreCheckoutQuery(update.pre_checkout_query.id);
      return;
    }

    if (update.callback_query) {
      const q = update.callback_query;
      await handleCallbackQuery(q.id, q.message?.chat?.id, q.data || "");
      return;
    }

    const msg = update.message;
    if (!msg) return;

    const chatId: number = msg.chat.id;
    const userId: number = msg.from?.id;

    if (isMaintenanceEnabled() && !msg.successful_payment) {
      const user = await storage.getUserByTelegramId(String(userId)).catch(() => null);
      if (!user?.isAdmin) {
        await sendMessage(chatId, `🔧 ${MAINTENANCE_MESSAGE}`);
        return;
      }
    }
    const firstName: string = msg.from?.first_name || "Пользователь";

    if (msg.successful_payment) {
      await handleSuccessfulPayment(chatId, userId, msg.successful_payment);
      return;
    }

    const text: string = msg.text || "";

    // Handle non-command text as a search query
    if (!text.startsWith("/")) {
      if (text.trim().length > 0) {
        await handleSearchText(chatId, userId, text);
      }
      return;
    }

    const parts = text.split(" ");
    const command = parts[0].split("@")[0].toLowerCase();
    const args = parts.slice(1).join(" ").trim();

    switch (command) {
      case "/start":
        await handleStartCommand(chatId, userId, firstName, args || undefined);
        break;
      case "/help":
        await handleHelpCommand(chatId);
        break;
      case "/vacancies":
        await handleVacanciesCommand(chatId, userId, args || undefined);
        break;
      case "/search":
        await handleSearchText(chatId, userId, args);
        break;
      case "/plans":
        await handlePlansCommand(chatId, userId);
        break;
      case "/profile":
        await handleProfileCommand(chatId, userId, firstName);
        break;
      case "/referral":
        await handleReferralCommand(chatId, userId);
        break;
      default:
        await sendMessage(chatId, "❓ Неизвестная команда. Используйте /help для списка команд.\n\n💡 Или просто напишите что ищете, например: <i>Retention Manager</i>", {
          reply_markup: miniAppButton("📱 Открыть VacaBot"),
        });
    }
  } catch (e) {
    console.error("[Bot] handleBotUpdate error:", e);
  }
}
