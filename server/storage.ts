import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { eq, and, desc, ilike, or, sql } from "drizzle-orm";
import {
  users, vacancies, subscriptions, savedVacancies, channels, parsedMessages, referrals,
  type User, type InsertUser,
  type Vacancy, type InsertVacancy,
  type Subscription, type InsertSubscription,
  type SavedVacancy, type InsertSavedVacancy,
  type Channel, type InsertChannel,
  type ParsedMessage, type InsertParsedMessage,
  type Referral, type InsertReferral,
} from "@shared/schema";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
export const db = drizzle(pool);

export interface IStorage {
  getUserByTelegramId(telegramId: string): Promise<User | undefined>;
  getUsers(): Promise<User[]>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(telegramId: string, data: Partial<InsertUser>): Promise<User>;
  deleteUser(telegramId: string): Promise<void>;
  getProUsers(): Promise<User[]>;

  getVacancies(filters?: { category?: string; search?: string; isRemote?: boolean; limit?: number; offset?: number }): Promise<Vacancy[]>;
  getVacancyById(id: number): Promise<Vacancy | undefined>;
  createVacancy(vacancy: InsertVacancy): Promise<Vacancy>;
  incrementVacancyViews(id: number): Promise<void>;
  getVacanciesCount(filters?: { category?: string; search?: string; isRemote?: boolean }): Promise<number>;
  checkDuplicateVacancy(title: string, company: string): Promise<boolean>;

  createSubscription(sub: InsertSubscription): Promise<Subscription>;
  updateSubscriptionStatus(id: number, status: string, paymentId?: string): Promise<void>;
  getUserSubscriptions(userId: number): Promise<Subscription[]>;
  getAllSubscriptions(): Promise<Subscription[]>;
  updateSubscription(id: number, data: Partial<InsertSubscription>): Promise<Subscription>;
  deleteSubscription(id: number): Promise<void>;

  saveVacancy(userId: number, vacancyId: number): Promise<void>;
  unsaveVacancy(userId: number, vacancyId: number): Promise<void>;
  getSavedVacancies(userId: number): Promise<Vacancy[]>;
  isVacancySaved(userId: number, vacancyId: number): Promise<boolean>;

  getAllChannels(): Promise<Channel[]>;
  getChannelById(channelId: string): Promise<Channel | undefined>;
  createChannel(channel: InsertChannel): Promise<Channel>;
  updateChannel(channelId: string, data: Partial<InsertChannel>): Promise<Channel>;
  deleteChannel(channelId: string): Promise<void>;
  incrementChannelParsedCount(channelId: string): Promise<void>;
  incrementChannelSpamCount(channelId: string): Promise<void>;
  updateChannelLastMessageId(channelId: string, messageId: number): Promise<void>;

  getParsedMessage(channelId: string, messageId: number): Promise<ParsedMessage | undefined>;
  createParsedMessage(msg: InsertParsedMessage): Promise<ParsedMessage>;
  getRecentParsedMessages(channelId: string, limit: number): Promise<ParsedMessage[]>;

  getStarsRevenue(): Promise<{ today: number; week: number; month: number; allTime: number; totalTransactions: number }>;
  ensureVipUsers(): Promise<void>;

  generateReferralCode(userId: number): Promise<string>;
  getUserByReferralCode(code: string): Promise<User | undefined>;
  setReferredBy(telegramId: string, referrerTelegramId: string): Promise<void>;
  createReferralReward(referrerId: number, referredUserId: number, planId: string): Promise<Referral>;
  getReferralStats(userId: number): Promise<{ totalReferred: number; totalRewarded: number; referrals: Referral[] }>;

  seedData(): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  async cleanupSeedVacancies(): Promise<void> {
    try {
      const seedVacs = await db.select({ id: vacancies.id }).from(vacancies).where(eq(vacancies.sourceChannel, "seed"));
      if (seedVacs.length > 0) {
        const seedIds = seedVacs.map(v => v.id);
        await db.delete(savedVacancies).where(sql`${savedVacancies.vacancyId} IN (${sql.join(seedIds.map(id => sql`${id}`), sql`, `)})`);
        await db.delete(vacancies).where(eq(vacancies.sourceChannel, "seed"));
        console.log(`[Cleanup] Removed ${seedVacs.length} seed vacancies from production DB`);
      }
    } catch (e) {
      console.error("[Cleanup] Failed to clean seed vacancies:", e);
    }
  }

  async getUserByTelegramId(telegramId: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.telegramId, telegramId));
    return user;
  }

  async getUsers(): Promise<User[]> {
    return db.select().from(users).orderBy(desc(users.createdAt));
  }

  async createUser(user: InsertUser): Promise<User> {
    const [created] = await db.insert(users).values(user).returning();
    return created;
  }

  async updateUser(telegramId: string, data: Partial<InsertUser>): Promise<User> {
    const [updated] = await db.update(users).set(data).where(eq(users.telegramId, telegramId)).returning();
    return updated;
  }

  async deleteUser(telegramId: string): Promise<void> {
    await db.delete(users).where(eq(users.telegramId, telegramId));
  }

  async getProUsers(): Promise<User[]> {
    return db
      .select()
      .from(users)
      .where(
        and(
          eq(users.planId, "pro"),
          sql`${users.planExpiresAt} > NOW()`
        )
      );
  }

  async getVacancies(filters?: { category?: string; search?: string; isRemote?: boolean; limit?: number; offset?: number }): Promise<Vacancy[]> {
    const conditions = [eq(vacancies.isActive, true)];
    if (filters?.category && filters.category !== "all") {
      conditions.push(eq(vacancies.category, filters.category));
    }
    if (filters?.isRemote) {
      conditions.push(eq(vacancies.isRemote, true));
    }
    if (filters?.search) {
      conditions.push(
        or(
          ilike(vacancies.title, `%${filters.search}%`),
          ilike(vacancies.company, `%${filters.search}%`),
        )!
      );
    }

    return db
      .select()
      .from(vacancies)
      .where(and(...conditions))
      .orderBy(desc(vacancies.isPremium), desc(vacancies.postedAt))
      .limit(filters?.limit ?? 50)
      .offset(filters?.offset ?? 0);
  }

  async getVacancyById(id: number): Promise<Vacancy | undefined> {
    const [vacancy] = await db.select().from(vacancies).where(eq(vacancies.id, id));
    return vacancy;
  }

  async createVacancy(vacancy: InsertVacancy): Promise<Vacancy> {
    const [created] = await db.insert(vacancies).values(vacancy).returning();
    return created;
  }

  async incrementVacancyViews(id: number): Promise<void> {
    await db.update(vacancies).set({ views: sql`${vacancies.views} + 1` }).where(eq(vacancies.id, id));
  }

  async getVacanciesCount(filters?: { category?: string; search?: string; isRemote?: boolean }): Promise<number> {
    const conditions = [eq(vacancies.isActive, true)];
    if (filters?.category && filters.category !== "all") {
      conditions.push(eq(vacancies.category, filters.category));
    }
    if (filters?.isRemote) {
      conditions.push(eq(vacancies.isRemote, true));
    }
    if (filters?.search) {
      conditions.push(
        or(
          ilike(vacancies.title, `%${filters.search}%`),
          ilike(vacancies.company, `%${filters.search}%`),
        )!
      );
    }
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)` })
      .from(vacancies)
      .where(and(...conditions));
    return Number(count);
  }

  async checkDuplicateVacancy(title: string, company: string): Promise<boolean> {
    const [row] = await db
      .select()
      .from(vacancies)
      .where(and(
        ilike(vacancies.title, title),
        ilike(vacancies.company, company),
        eq(vacancies.isActive, true),
      ))
      .limit(1);
    return !!row;
  }

  async createSubscription(sub: InsertSubscription): Promise<Subscription> {
    const [created] = await db.insert(subscriptions).values(sub).returning();
    return created;
  }

  async updateSubscriptionStatus(id: number, status: string, paymentId?: string): Promise<void> {
    await db.update(subscriptions).set({ status, telegramPaymentId: paymentId }).where(eq(subscriptions.id, id));
  }

  async getUserSubscriptions(userId: number): Promise<Subscription[]> {
    return db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).orderBy(desc(subscriptions.createdAt));
  }

  async getAllSubscriptions(): Promise<Subscription[]> {
    return db.select().from(subscriptions).orderBy(desc(subscriptions.createdAt));
  }

  async updateSubscription(id: number, data: Partial<InsertSubscription>): Promise<Subscription> {
    const [updated] = await db.update(subscriptions).set(data).where(eq(subscriptions.id, id)).returning();
    return updated;
  }

  async deleteSubscription(id: number): Promise<void> {
    await db.delete(subscriptions).where(eq(subscriptions.id, id));
  }

  async saveVacancy(userId: number, vacancyId: number): Promise<void> {
    const exists = await this.isVacancySaved(userId, vacancyId);
    if (!exists) {
      await db.insert(savedVacancies).values({ userId, vacancyId });
    }
  }

  async unsaveVacancy(userId: number, vacancyId: number): Promise<void> {
    await db.delete(savedVacancies).where(and(eq(savedVacancies.userId, userId), eq(savedVacancies.vacancyId, vacancyId)));
  }

  async getSavedVacancies(userId: number): Promise<Vacancy[]> {
    const saved = await db
      .select({ vacancy: vacancies })
      .from(savedVacancies)
      .innerJoin(vacancies, eq(savedVacancies.vacancyId, vacancies.id))
      .where(eq(savedVacancies.userId, userId))
      .orderBy(desc(savedVacancies.savedAt));
    return saved.map(s => s.vacancy);
  }

  async isVacancySaved(userId: number, vacancyId: number): Promise<boolean> {
    const [row] = await db
      .select()
      .from(savedVacancies)
      .where(and(eq(savedVacancies.userId, userId), eq(savedVacancies.vacancyId, vacancyId)));
    return !!row;
  }

  async getAllChannels(): Promise<Channel[]> {
    return db.select().from(channels).orderBy(desc(channels.addedAt));
  }

  async getChannelWithVacancyCount(channelId: string): Promise<{ channel: Channel; vacancyCount: number } | undefined> {
    const channel = await this.getChannelById(channelId);
    if (!channel) return undefined;
    const [{ count }] = await db
      .select({ count: sql<number>`CAST(COUNT(*) AS INTEGER)` })
      .from(vacancies)
      .where(eq(vacancies.sourceChannel, channelId));
    return { channel, vacancyCount: count || 0 };
  }

  async getAllChannelsWithVacancyCounts(): Promise<Array<Channel & { vacancyCount: number }>> {
    const channelList = await this.getAllChannels();
    const counts: Record<string, number> = {};
    const result = await db
      .select({ channelId: vacancies.sourceChannel, count: sql<number>`CAST(COUNT(*) AS INTEGER)` })
      .from(vacancies)
      .groupBy(vacancies.sourceChannel);
    result.forEach(r => {
      if (r.channelId) counts[r.channelId] = r.count || 0;
    });
    return channelList.map(ch => ({ ...ch, vacancyCount: counts[ch.channelId] || 0 }));
  }

  async getChannelById(channelId: string): Promise<Channel | undefined> {
    const [channel] = await db.select().from(channels).where(eq(channels.channelId, channelId));
    return channel;
  }

  async createChannel(channel: InsertChannel): Promise<Channel> {
    const [created] = await db.insert(channels).values(channel).returning();
    return created;
  }

  async updateChannel(channelId: string, data: Partial<InsertChannel>): Promise<Channel> {
    const [updated] = await db.update(channels).set(data).where(eq(channels.channelId, channelId)).returning();
    return updated;
  }

  async deleteChannel(channelId: string): Promise<void> {
    await db.delete(channels).where(eq(channels.channelId, channelId));
  }

  async incrementChannelParsedCount(channelId: string): Promise<void> {
    await db.update(channels).set({ totalParsed: sql`${channels.totalParsed} + 1` }).where(eq(channels.channelId, channelId));
  }

  async incrementChannelSpamCount(channelId: string): Promise<void> {
    await db.update(channels).set({ totalSpamFiltered: sql`${channels.totalSpamFiltered} + 1` }).where(eq(channels.channelId, channelId));
  }

  async updateChannelLastMessageId(channelId: string, messageId: number): Promise<void> {
    await db.update(channels).set({ lastParsedMessageId: messageId }).where(eq(channels.channelId, channelId));
  }

  async getParsedMessage(channelId: string, messageId: number): Promise<ParsedMessage | undefined> {
    const [msg] = await db
      .select()
      .from(parsedMessages)
      .where(and(eq(parsedMessages.channelId, channelId), eq(parsedMessages.messageId, messageId)));
    return msg;
  }

  async createParsedMessage(msg: InsertParsedMessage): Promise<ParsedMessage> {
    const [created] = await db.insert(parsedMessages).values(msg).returning();
    return created;
  }

  async getRecentParsedMessages(channelId: string, limit: number): Promise<ParsedMessage[]> {
    return db
      .select()
      .from(parsedMessages)
      .where(eq(parsedMessages.channelId, channelId))
      .orderBy(desc(parsedMessages.processedAt))
      .limit(limit);
  }

  async getStarsRevenue(): Promise<{ today: number; week: number; month: number; allTime: number; totalTransactions: number }> {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(todayStart);
    weekStart.setDate(weekStart.getDate() - 7);
    const monthStart = new Date(todayStart);
    monthStart.setDate(monthStart.getDate() - 30);

    const paidSubs = await db
      .select({ starsAmount: subscriptions.starsAmount, createdAt: subscriptions.createdAt })
      .from(subscriptions)
      .where(eq(subscriptions.status, "paid"));

    let today = 0, week = 0, month = 0, allTime = 0;
    for (const s of paidSubs) {
      const amt = s.starsAmount;
      const date = s.createdAt ? new Date(s.createdAt) : null;
      allTime += amt;
      if (date) {
        if (date >= todayStart) today += amt;
        if (date >= weekStart) week += amt;
        if (date >= monthStart) month += amt;
      }
    }
    return { today, week, month, allTime, totalTransactions: paidSubs.length };
  }

  async ensureVipUsers(): Promise<void> {
    const proExpiry = new Date("2099-12-31T23:59:59Z");
    const vipUsers = [
      { telegramId: "7085470065", username: "alexastin", firstName: "Алекс", isAdmin: true },
      { telegramId: "462656570", username: "rina_shat", firstName: "Рина", isAdmin: false },
    ];
    for (const u of vipUsers) {
      try {
        const existing = await this.getUserByTelegramId(u.telegramId);
        if (existing) {
          await db.update(users)
            .set({ planId: "pro", planExpiresAt: proExpiry, isAdmin: u.isAdmin })
            .where(eq(users.telegramId, u.telegramId));
        } else {
          await db.insert(users).values({
            telegramId: u.telegramId,
            username: u.username,
            firstName: u.firstName,
            planId: "pro",
            planExpiresAt: proExpiry,
            isAdmin: u.isAdmin,
          });
        }
        console.log(`[VIP] Ensured Pro plan for @${u.username}`);
      } catch (e) {
        console.error(`[VIP] Failed to ensure plan for @${u.username}:`, e);
      }
    }
  }

  async generateReferralCode(userId: number): Promise<string> {
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user) throw new Error("User not found");
    if (user.referralCode) return user.referralCode;
    const code = `ref_${user.telegramId.slice(-6)}_${Math.random().toString(36).slice(2, 6)}`;
    await db.update(users).set({ referralCode: code }).where(eq(users.id, userId));
    return code;
  }

  async getUserByReferralCode(code: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.referralCode, code));
    return user;
  }

  async setReferredBy(telegramId: string, referrerTelegramId: string): Promise<void> {
    await db.update(users).set({ referredBy: referrerTelegramId }).where(eq(users.telegramId, telegramId));
  }

  async createReferralReward(referrerId: number, referredUserId: number, planId: string): Promise<Referral> {
    const [created] = await db.insert(referrals).values({
      referrerId,
      referredUserId,
      planId,
      rewardDays: 2,
      status: "rewarded",
    }).returning();
    return created;
  }

  async getReferralStats(userId: number): Promise<{ totalReferred: number; totalRewarded: number; referrals: Referral[] }> {
    const allReferrals = await db.select().from(referrals).where(eq(referrals.referrerId, userId)).orderBy(desc(referrals.createdAt));
    const rewarded = allReferrals.filter(r => r.status === "rewarded");
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    const referred = user ? await db.select().from(users).where(eq(users.referredBy, user.telegramId)) : [];
    return {
      totalReferred: referred.length,
      totalRewarded: rewarded.length,
      referrals: allReferrals,
    };
  }

  async seedData(): Promise<void> {
    // Seed data disabled - only use vacancies from Telegram channels
    return;
    
    // Old seed data below (kept for reference only, not executed)
    const existing = await db.select().from(vacancies).limit(1);
    if (existing.length > 0) return;

    const seedVacancies: InsertVacancy[] = [
      {
        title: "Senior React Developer",
        company: "TechCorp Global",
        location: "Москва",
        salary: "250 000 – 350 000 ₽",
        category: "it",
        employment: "Полная занятость",
        experience: "3–5 лет",
        description: "Мы ищем опытного разработчика для создания высоконагруженных веб-приложений. Вы будете работать в команде из 12 человек над продуктом с аудиторией 2 млн пользователей.",
        requirements: "React 18+, TypeScript, Redux Toolkit, GraphQL, Node.js, знание принципов SOLID, опыт CI/CD.",
        contactEmail: "hr@techcorp.ru",
        contactTelegram: "@techcorp_hr",
        isRemote: false,
        isPremium: true,
        sourceChannel: "seed",
      },
      {
        title: "Python Backend Engineer",
        company: "DataFlow Systems",
        location: "Санкт-Петербург",
        salary: "180 000 – 250 000 ₽",
        category: "it",
        employment: "Полная занятость",
        experience: "2–4 года",
        description: "Разработка и поддержка микросервисной архитектуры для обработки финансовых данных в реальном времени.",
        requirements: "Python 3.10+, FastAPI, PostgreSQL, Redis, Docker, Kubernetes, опыт работы с очередями сообщений (Kafka/RabbitMQ).",
        contactEmail: "jobs@dataflow.io",
        contactTelegram: "@dataflow_team",
        isRemote: true,
        isPremium: true,
        sourceChannel: "seed",
      },
      {
        title: "UX/UI Designer",
        company: "Creative Studio",
        location: "Удалённо",
        salary: "120 000 – 180 000 ₽",
        category: "design",
        employment: "Полная занятость",
        experience: "2–3 года",
        description: "Ищем дизайнера для создания пользовательских интерфейсов мобильных приложений в сфере финтех.",
        requirements: "Figma, Sketch, Adobe XD, понимание UX-исследований, опыт разработки дизайн-систем, портфолио обязательно.",
        contactEmail: "design@creativestudio.ru",
        contactTelegram: "@cs_jobs",
        isRemote: true,
        isPremium: false,
        sourceChannel: "seed",
      },
      {
        title: "DevOps Engineer",
        company: "CloudBase",
        location: "Москва",
        salary: "220 000 – 300 000 ₽",
        category: "it",
        employment: "Полная занятость",
        experience: "3–6 лет",
        description: "Построение и поддержка инфраструктуры для SaaS-платформы. Работа с командой из 20 инженеров.",
        requirements: "Kubernetes, Terraform, AWS/GCP, CI/CD, мониторинг (Prometheus, Grafana), опыт настройки безопасности.",
        contactEmail: "devops@cloudbase.ru",
        contactTelegram: "@cloudbase_hr",
        isRemote: false,
        isPremium: false,
        sourceChannel: "seed",
      },
      {
        title: "Маркетолог / Performance Manager",
        company: "GrowthLab",
        location: "Москва",
        salary: "100 000 – 160 000 ₽",
        category: "marketing",
        employment: "Полная занятость",
        experience: "1–3 года",
        description: "Управление рекламными кампаниями в Google Ads, Яндекс.Директ, социальных сетях. Аналитика и оптимизация ROI.",
        requirements: "Опыт работы с рекламными кабинетами, знание Google Analytics, умение работать с большими данными, A/B тестирование.",
        contactEmail: "hr@growthlab.ru",
        contactTelegram: "@growthlab_jobs",
        isRemote: false,
        isPremium: false,
        sourceChannel: "seed",
      },
      {
        title: "Product Manager",
        company: "StartupXYZ",
        location: "Удалённо",
        salary: "200 000 – 280 000 ₽",
        category: "management",
        employment: "Полная занятость",
        experience: "3–5 лет",
        description: "Развитие B2B SaaS продукта: работа с командой разработки, аналитика, стратегия роста, взаимодействие с клиентами.",
        requirements: "Опыт в роли PM не менее 3 лет, понимание Agile/Scrum, навыки работы с данными, опыт в B2B продуктах.",
        contactEmail: "pm@startupxyz.io",
        contactTelegram: "@sxyz_team",
        isRemote: true,
        isPremium: true,
        sourceChannel: "seed",
      },
      {
        title: "Финансовый аналитик",
        company: "InvestBridge",
        location: "Москва",
        salary: "150 000 – 220 000 ₽",
        category: "finance",
        employment: "Полная занятость",
        experience: "2–4 года",
        description: "Анализ финансовой отчётности компаний, подготовка инвестиционных меморандумов, оценка бизнесов для M&A сделок.",
        requirements: "Высшее экономическое образование, Excel (продвинутый), знание МСФО, опыт финансового моделирования.",
        contactEmail: "finance@investbridge.ru",
        contactTelegram: "@ib_careers",
        isRemote: false,
        isPremium: false,
        sourceChannel: "seed",
      },
      {
        title: "HR Business Partner",
        company: "PeopleFirst",
        location: "Санкт-Петербург",
        salary: "130 000 – 170 000 ₽",
        category: "hr",
        employment: "Полная занятость",
        experience: "3–5 лет",
        description: "Партнёрство с бизнес-юнитами в вопросах управления персоналом, развития талантов и организационного дизайна.",
        requirements: "Опыт работы HR BP, знание трудового законодательства, навыки коучинга, опыт оргдизайна и change management.",
        contactEmail: "hr@peoplefirst.ru",
        contactTelegram: "@pf_jobs",
        isRemote: false,
        isPremium: false,
        sourceChannel: "seed",
      },
      {
        title: "iOS Developer (Swift)",
        company: "MobileFirst",
        location: "Удалённо",
        salary: "270 000 – 380 000 ₽",
        category: "it",
        employment: "Полная занятость",
        experience: "3–6 лет",
        description: "Разработка нативного iOS-приложения для сферы e-commerce. Миллионная аудитория, сложная архитектура.",
        requirements: "Swift 5.9+, SwiftUI, UIKit, Combine, Core Data, работа с REST/GraphQL API, опыт публикации в App Store.",
        contactEmail: "mobile@mobilefirst.tech",
        contactTelegram: "@mf_recruit",
        isRemote: true,
        isPremium: true,
        sourceChannel: "seed",
      },
      {
        title: "Руководитель отдела продаж",
        company: "SalesPro",
        location: "Москва",
        salary: "180 000 – 350 000 ₽",
        category: "sales",
        employment: "Полная занятость",
        experience: "5+ лет",
        description: "Управление командой из 15 менеджеров по продажам B2B-сегмента. Планирование, KPI, развитие продавцов.",
        requirements: "Опыт в продажах B2B 5+ лет, из них 2+ года в роли руководителя, сильные лидерские качества, опыт с CRM.",
        contactEmail: "sales@salespro.ru",
        contactTelegram: "@sp_careers",
        isRemote: false,
        isPremium: false,
        sourceChannel: "seed",
      },
      {
        title: "Graphic Designer",
        company: "BrandHouse",
        location: "Удалённо",
        salary: "80 000 – 130 000 ₽",
        category: "design",
        employment: "Проектная работа",
        experience: "1–3 года",
        description: "Создание фирменного стиля, полиграфических материалов, баннеров для онлайн и офлайн продвижения брендов.",
        requirements: "Adobe Illustrator, Adobe Photoshop, Figma, знание типографики и композиции, портфолио обязательно.",
        contactEmail: "creative@brandhouse.ru",
        contactTelegram: "@bh_design",
        isRemote: true,
        isPremium: false,
        sourceChannel: "seed",
      },
      {
        title: "Data Scientist",
        company: "AILabs",
        location: "Москва",
        salary: "300 000 – 450 000 ₽",
        category: "it",
        employment: "Полная занятость",
        experience: "3–5 лет",
        description: "Разработка ML-моделей для предсказания поведения пользователей, рекомендательных систем и NLP-задач.",
        requirements: "Python, PyTorch/TensorFlow, опыт с LLM, знание статистики, ML в production, публикации или открытые проекты приветствуются.",
        contactEmail: "ai@ailabs.tech",
        contactTelegram: "@ailabs_hr",
        isRemote: false,
        isPremium: true,
        sourceChannel: "seed",
      },
    ];

    await db.insert(vacancies).values(seedVacancies);
  }
}

export const storage = new DatabaseStorage();
