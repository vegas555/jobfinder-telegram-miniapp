import { pgTable, text, integer, boolean, timestamp, varchar, serial } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  telegramId: text("telegram_id").notNull().unique(),
  username: text("username"),
  firstName: text("first_name"),
  lastName: text("last_name"),
  photoUrl: text("photo_url"),
  planId: text("plan_id").default("free"),
  planExpiresAt: timestamp("plan_expires_at"),
  starsSpent: integer("stars_spent").default(0),
  isAdmin: boolean("is_admin").default(false),
  referralCode: text("referral_code").unique(),
  referredBy: text("referred_by"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const vacancies = pgTable("vacancies", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  company: text("company").notNull(),
  location: text("location").notNull(),
  salary: text("salary"),
  category: text("category").notNull(),
  employment: text("employment").notNull(),
  experience: text("experience").notNull(),
  description: text("description").notNull(),
  requirements: text("requirements").notNull(),
  contactEmail: text("contact_email"),
  contactTelegram: text("contact_telegram"),
  isRemote: boolean("is_remote").default(false),
  isPremium: boolean("is_premium").default(false),
  isActive: boolean("is_active").default(true),
  views: integer("views").default(0),
  sourceChannel: text("source_channel"),
  sourceMessageId: integer("source_message_id"),
  postedAt: timestamp("posted_at").defaultNow(),
});

export const subscriptions = pgTable("subscriptions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  planId: text("plan_id").notNull(),
  starsAmount: integer("stars_amount").notNull(),
  telegramPaymentId: text("telegram_payment_id"),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at").defaultNow(),
  expiresAt: timestamp("expires_at"),
});

export const savedVacancies = pgTable("saved_vacancies", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  vacancyId: integer("vacancy_id").notNull(),
  savedAt: timestamp("saved_at").defaultNow(),
});

export const channels = pgTable("channels", {
  id: serial("id").primaryKey(),
  channelId: text("channel_id").notNull().unique(),
  channelName: text("channel_name").notNull(),
  channelUsername: text("channel_username"),
  category: text("category").notNull().default("other"),
  isActive: boolean("is_active").default(true),
  lastParsedMessageId: integer("last_parsed_message_id").default(0),
  totalParsed: integer("total_parsed").default(0),
  totalSpamFiltered: integer("total_spam_filtered").default(0),
  addedAt: timestamp("added_at").defaultNow(),
});

export const referrals = pgTable("referrals", {
  id: serial("id").primaryKey(),
  referrerId: integer("referrer_id").notNull(),
  referredUserId: integer("referred_user_id").notNull(),
  planId: text("plan_id").notNull(),
  rewardDays: integer("reward_days").notNull().default(2),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const parsedMessages = pgTable("parsed_messages", {
  id: serial("id").primaryKey(),
  channelId: text("channel_id").notNull(),
  messageId: integer("message_id").notNull(),
  rawText: text("raw_text").notNull(),
  isSpam: boolean("is_spam").default(false),
  spamReason: text("spam_reason"),
  vacancyId: integer("vacancy_id"),
  processedAt: timestamp("processed_at").defaultNow(),
});

export const insertUserSchema = createInsertSchema(users).omit({ id: true, createdAt: true });
export const insertVacancySchema = createInsertSchema(vacancies).omit({ id: true, postedAt: true, views: true });
export const insertSubscriptionSchema = createInsertSchema(subscriptions).omit({ id: true, createdAt: true });
export const insertSavedVacancySchema = createInsertSchema(savedVacancies).omit({ id: true, savedAt: true });
export const insertChannelSchema = createInsertSchema(channels).omit({ id: true, addedAt: true, totalParsed: true, totalSpamFiltered: true });
export const insertReferralSchema = createInsertSchema(referrals).omit({ id: true, createdAt: true });
export const insertParsedMessageSchema = createInsertSchema(parsedMessages).omit({ id: true, processedAt: true });

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type InsertVacancy = z.infer<typeof insertVacancySchema>;
export type Vacancy = typeof vacancies.$inferSelect;
export type InsertSubscription = z.infer<typeof insertSubscriptionSchema>;
export type Subscription = typeof subscriptions.$inferSelect;
export type InsertSavedVacancy = z.infer<typeof insertSavedVacancySchema>;
export type SavedVacancy = typeof savedVacancies.$inferSelect;
export type InsertChannel = z.infer<typeof insertChannelSchema>;
export type Channel = typeof channels.$inferSelect;
export type InsertReferral = z.infer<typeof insertReferralSchema>;
export type Referral = typeof referrals.$inferSelect;
export type InsertParsedMessage = z.infer<typeof insertParsedMessageSchema>;
export type ParsedMessage = typeof parsedMessages.$inferSelect;

export const PLANS = {
  free: {
    id: "free",
    name: "Бесплатный",
    stars: 0,
    price: "Бесплатно",
    period: "",
    color: "gray",
    features: [
      "3 вакансии в день",
      "Базовый поиск",
      "Без контактных данных",
    ],
    limit: 3,
  },
  basic: {
    id: "basic",
    name: "Базовый",
    stars: 250,
    price: "250 ⭐",
    period: "в неделю",
    color: "blue",
    features: [
      "Безлимитный просмотр",
      "Контактные данные",
      "Расширенный поиск",
      "Фильтр по категориям",
    ],
    limit: -1,
    durationDays: 7,
  },
  pro: {
    id: "pro",
    name: "Про",
    stars: 1300,
    price: "1300 ⭐",
    period: "в месяц",
    color: "purple",
    features: [
      "Всё из Базового",
      "ИИ-ассистент по карьере",
      "Уведомления о новых вакансиях",
      "Приоритетная поддержка",
      "Сохранение вакансий",
      "Аналитика откликов",
    ],
    limit: -1,
    durationDays: 30,
  },
  pro_weekly: {
    id: "pro_weekly",
    name: "Про",
    stars: 500,
    price: "500 ⭐",
    period: "1 неделя",
    color: "purple",
    features: [
      "Всё из Базового",
      "ИИ-ассистент по карьере",
      "Уведомления о новых вакансиях",
      "Приоритетная поддержка",
      "Сохранение вакансий",
      "Аналитика откликов",
    ],
    limit: -1,
    durationDays: 7,
  },
} as const;

export const CATEGORIES = [
  { id: "it", label: "IT / Разработка", icon: "💻" },
  { id: "design", label: "Дизайн", icon: "🎨" },
  { id: "marketing", label: "Маркетинг", icon: "📢" },
  { id: "sales", label: "Продажи", icon: "💼" },
  { id: "finance", label: "Финансы", icon: "💰" },
  { id: "hr", label: "HR / Персонал", icon: "👥" },
  { id: "management", label: "Менеджмент", icon: "📊" },
  { id: "education", label: "Образование", icon: "📚" },
  { id: "medicine", label: "Медицина", icon: "🏥" },
  { id: "other", label: "Другое", icon: "🔧" },
] as const;
