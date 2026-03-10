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

export const insertUserSchema = createInsertSchema(users).omit({ id: true, createdAt: true });
export const insertVacancySchema = createInsertSchema(vacancies).omit({ id: true, postedAt: true, views: true });
export const insertSubscriptionSchema = createInsertSchema(subscriptions).omit({ id: true, createdAt: true });
export const insertSavedVacancySchema = createInsertSchema(savedVacancies).omit({ id: true, savedAt: true });

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type InsertVacancy = z.infer<typeof insertVacancySchema>;
export type Vacancy = typeof vacancies.$inferSelect;
export type InsertSubscription = z.infer<typeof insertSubscriptionSchema>;
export type Subscription = typeof subscriptions.$inferSelect;
export type InsertSavedVacancy = z.infer<typeof insertSavedVacancySchema>;
export type SavedVacancy = typeof savedVacancies.$inferSelect;

export const PLANS = {
  free: {
    id: "free",
    name: "Бесплатный",
    stars: 0,
    price: "Бесплатно",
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
    color: "blue",
    features: [
      "Безлимитный просмотр",
      "Контактные данные",
      "Расширенный поиск",
      "Подписка на категории",
    ],
    limit: -1,
  },
  pro: {
    id: "pro",
    name: "Про",
    stars: 500,
    price: "500 ⭐",
    color: "purple",
    features: [
      "Всё из Базового",
      "Уведомления о новых вакансиях",
      "Приоритетная поддержка",
      "Сохранение вакансий",
      "Аналитика откликов",
    ],
    limit: -1,
  },
  business: {
    id: "business",
    name: "Бизнес",
    stars: 1000,
    price: "1000 ⭐",
    color: "gold",
    features: [
      "Всё из Про",
      "Размещение 5 вакансий",
      "Выделенный менеджер",
      "Аналитика просмотров",
      "Приоритетный показ",
    ],
    limit: -1,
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
