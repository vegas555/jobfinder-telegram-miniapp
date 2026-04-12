import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { PLANS } from "@shared/schema";
import { processIncomingMessage, getParsingStats } from "./channel-parser";
import { checkSpam, isVacancyPost } from "./spam-filter";
import { handleBotUpdate, createInvoiceLink, getBotStarBalance } from "./bot";
import { isMaintenanceEnabled, toggleMaintenance, MAINTENANCE_MESSAGE } from "./maintenance";
import { seedPopularChannels } from "./seed-channels";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  if (process.env.NODE_ENV === "production") {
    storage.cleanupSeedVacancies().catch(e => console.error("[Cleanup] Error:", e));
    storage.ensureVipUsers().catch(e => console.error("[VIP] Error:", e));
  }
  seedPopularChannels().catch(e => console.error("[SeedChannels] Error:", e));

  app.get("/api/vacancies", async (req, res) => {
    try {
      const { category, search, isRemote, limit, offset } = req.query;
      const filters = {
        category: category as string | undefined,
        search: search as string | undefined,
        isRemote: isRemote === "true" ? true : undefined,
        limit: limit ? parseInt(limit as string) : 20,
        offset: offset ? parseInt(offset as string) : 0,
      };
      const [items, total] = await Promise.all([
        storage.getVacancies(filters),
        storage.getVacanciesCount(filters),
      ]);
      res.json({ items, total });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Failed to fetch vacancies" });
    }
  });

  app.get("/api/vacancies/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const vacancy = await storage.getVacancyById(id);
      if (!vacancy) return res.status(404).json({ error: "Not found" });
      await storage.incrementVacancyViews(id);

      const telegramId = req.query.telegramId as string | undefined;
      const ADMIN_TELEGRAM_IDS = ["7085470065", "alexastin_admin"];
      let hasAccess = false;
      if (telegramId) {
        if (ADMIN_TELEGRAM_IDS.includes(telegramId)) {
          hasAccess = true;
        } else {
          const user = await storage.getUserByTelegramId(telegramId);
          if (user && (user.planId === "basic" || user.planId === "pro")) {
            if (user.planExpiresAt && new Date(user.planExpiresAt) > new Date()) {
              hasAccess = true;
            }
          }
        }
      }

      // hasContacts = true means the vacancy actually has contact info in DB
      const hasContacts = !!(vacancy.contactEmail || vacancy.contactTelegram);

      if (!hasAccess) {
        res.json({
          ...vacancy,
          contactEmail: null,
          contactTelegram: null,
          hasContacts,
        });
      } else {
        res.json({ ...vacancy, hasContacts });
      }
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch vacancy" });
    }
  });

  app.post("/api/auth/telegram", async (req, res) => {
    try {
      const { telegramId, username, firstName, lastName, photoUrl } = req.body;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });

      // @alexastin: Telegram ID 7085470065, username "alexastin"
      const isAdminUser = username === "alexastin" || telegramId === "7085470065" || telegramId === 7085470065;
      const adminProExpiry = new Date("2099-12-31");

      let user = await storage.getUserByTelegramId(String(telegramId));
      if (!user) {
        user = await storage.createUser({
          telegramId: String(telegramId),
          username: username || null,
          firstName: firstName || null,
          lastName: lastName || null,
          photoUrl: photoUrl || null,
          planId: isAdminUser ? "pro" : "free",
          planExpiresAt: isAdminUser ? adminProExpiry : null,
          isAdmin: isAdminUser,
        });
      } else {
        user = await storage.updateUser(String(telegramId), {
          username: username || user.username,
          firstName: firstName || user.firstName,
          lastName: lastName || user.lastName,
          photoUrl: photoUrl || user.photoUrl,
          ...(isAdminUser && { planId: "pro", planExpiresAt: adminProExpiry, isAdmin: true }),
        });
      }
      res.json(user);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Auth failed" });
    }
  });

  app.get("/api/users/:telegramId", async (req, res) => {
    try {
      const user = await storage.getUserByTelegramId(req.params.telegramId);
      if (!user) return res.status(404).json({ error: "Not found" });
      res.json(user);
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch user" });
    }
  });

  app.post("/api/subscriptions/create-invoice", async (req, res) => {
    try {
      const { userId, planId } = req.body;
      const plan = PLANS[planId as keyof typeof PLANS];
      if (!plan || plan.id === "free") return res.status(400).json({ error: "Invalid plan" });

      const durationDays = (plan as any).durationDays || 30;
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + durationDays);

      const sub = await storage.createSubscription({
        userId,
        planId,
        starsAmount: plan.stars,
        status: "pending",
        expiresAt,
      });

      const invoiceUrl = await createInvoiceLink(planId, sub.id);

      res.json({
        subscriptionId: sub.id,
        planId,
        planName: plan.name,
        starsAmount: plan.stars,
        invoiceUrl,
        title: `VacaBot — ${plan.name}`,
        description: `Подписка на план "${plan.name}" (${plan.period})`,
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Failed to create invoice" });
    }
  });

  app.post("/api/subscriptions/confirm", async (req, res) => {
    try {
      const { subscriptionId, telegramPaymentId, telegramId, planId } = req.body;
      if (!subscriptionId || !telegramId) return res.status(400).json({ error: "Missing params" });

      await storage.updateSubscriptionStatus(subscriptionId, "paid", telegramPaymentId);

      const plan = PLANS[planId as keyof typeof PLANS];
      const durationDays = (plan as any).durationDays || 30;
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + durationDays);

      const user = await storage.updateUser(telegramId, {
        planId,
        planExpiresAt: expiresAt,
      });

      res.json({ success: true, user });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Failed to confirm payment" });
    }
  });

  app.get("/api/users/:telegramId/subscriptions", async (req, res) => {
    try {
      const user = await storage.getUserByTelegramId(req.params.telegramId);
      if (!user) return res.status(404).json({ error: "Not found" });
      const subs = await storage.getUserSubscriptions(user.id);
      res.json(subs);
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch subscriptions" });
    }
  });

  app.get("/api/admin/subscribers", async (req, res) => {
    try {
      const { telegramId } = req.query;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });
      const user = await storage.getUserByTelegramId(String(telegramId));
      if (!user?.isAdmin) return res.status(403).json({ error: "Admin required" });
      const users = await storage.getUsers();
      const subscriptions = await storage.getAllSubscriptions();
      const activeMap = new Map<number, boolean>();
      const latestMap = new Map<number, (typeof subscriptions)[number]>();
      for (const sub of subscriptions) {
        if (!latestMap.has(sub.userId)) latestMap.set(sub.userId, sub);
        if (sub.status === "paid" && sub.expiresAt && new Date(sub.expiresAt) > new Date()) activeMap.set(sub.userId, true);
      }
      res.json({
        totalUsers: users.length,
        activeSubscribers: users.filter(u => activeMap.has(u.id)).length,
        users: users.map(u => {
          const latest = latestMap.get(u.id) || null;
          return { ...u, latestSubscription: latest, isActiveSubscriber: activeMap.has(u.id) };
        }),
      });
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch subscribers" });
    }
  });

  app.get("/api/admin/subscribers/:telegramId/subscriptions", async (req, res) => {
    try {
      const { telegramId } = req.query;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });
      const admin = await storage.getUserByTelegramId(String(telegramId));
      if (!admin?.isAdmin) return res.status(403).json({ error: "Admin required" });
      const target = await storage.getUserByTelegramId(decodeURIComponent(req.params.telegramId));
      if (!target) return res.status(404).json({ error: "User not found" });
      const subscriptions = await storage.getUserSubscriptions(target.id);
      res.json({ user: target, subscriptions });
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch subscription history" });
    }
  });

  app.post("/api/admin/subscribers", async (req, res) => {
    try {
      const { telegramId, subscriberTelegramId, username, firstName, lastName, planId, expiresAt, starsSpent } = req.body;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });
      const user = await storage.getUserByTelegramId(String(telegramId));
      if (!user?.isAdmin) return res.status(403).json({ error: "Admin required" });
      if (!subscriberTelegramId || !planId || !expiresAt) return res.status(400).json({ error: "subscriberTelegramId, planId and expiresAt required" });
      const existing = await storage.getUserByTelegramId(String(subscriberTelegramId));
      const target = existing ?? await storage.createUser({
        telegramId: String(subscriberTelegramId),
        username: username || null,
        firstName: firstName || null,
        lastName: lastName || null,
        photoUrl: null,
        planId,
        planExpiresAt: new Date(expiresAt),
        starsSpent: starsSpent ?? 0,
        isAdmin: false,
        referredBy: null,
        referralCode: null,
      });
      const updated = existing ? await storage.updateUser(String(subscriberTelegramId), { username: username || existing.username, firstName: firstName || existing.firstName, lastName: lastName || existing.lastName, planId, planExpiresAt: new Date(expiresAt), starsSpent: starsSpent ?? existing.starsSpent ?? 0 }) : target;
      const sub = await storage.createSubscription({ userId: updated.id, planId, starsAmount: starsSpent ?? 0, status: "paid", expiresAt: new Date(expiresAt) });
      res.json({ user: updated, subscription: sub });
    } catch (e) {
      res.status(500).json({ error: "Failed to create subscriber" });
    }
  });

  app.patch("/api/admin/subscribers/:telegramId", async (req, res) => {
    try {
      const { telegramId } = req.body;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });
      const admin = await storage.getUserByTelegramId(String(telegramId));
      if (!admin?.isAdmin) return res.status(403).json({ error: "Admin required" });
      const targetTelegramId = decodeURIComponent(req.params.telegramId);
      const { planId, expiresAt, username, firstName, lastName } = req.body;
      const target = await storage.getUserByTelegramId(targetTelegramId);
      if (!target) return res.status(404).json({ error: "User not found" });
      const updated = await storage.updateUser(targetTelegramId, {
        username: username ?? target.username,
        firstName: firstName ?? target.firstName,
        lastName: lastName ?? target.lastName,
        ...(planId ? { planId } : {}),
        ...(expiresAt ? { planExpiresAt: new Date(expiresAt) } : {}),
      });
      res.json(updated);
    } catch (e) {
      res.status(500).json({ error: "Failed to update subscriber" });
    }
  });

  app.delete("/api/admin/subscribers/:telegramId", async (req, res) => {
    try {
      const { telegramId } = req.body;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });
      const admin = await storage.getUserByTelegramId(String(telegramId));
      if (!admin?.isAdmin) return res.status(403).json({ error: "Admin required" });
      await storage.deleteUser(decodeURIComponent(req.params.telegramId));
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: "Failed to delete subscriber" });
    }
  });

  app.get("/api/admin/subscribers/export", async (req, res) => {
    try {
      const { telegramId } = req.query;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });
      const admin = await storage.getUserByTelegramId(String(telegramId));
      if (!admin?.isAdmin) return res.status(403).json({ error: "Admin required" });
      const users = await storage.getUsers();
      const subs = await storage.getAllSubscriptions();
      const latest = new Map<number, (typeof subs)[number]>();
      for (const sub of subs) if (!latest.has(sub.userId)) latest.set(sub.userId, sub);
      const rows = users.map(u => {
        const s = latest.get(u.id);
        return {
          telegramId: u.telegramId,
          username: u.username || "",
          firstName: u.firstName || "",
          lastName: u.lastName || "",
          planId: u.planId || "",
          planExpiresAt: u.planExpiresAt ? new Date(u.planExpiresAt).toISOString() : "",
          isAdmin: u.isAdmin ? "yes" : "no",
          starsSpent: u.starsSpent ?? 0,
          latestSubscriptionStatus: s?.status || "",
          latestSubscriptionPlan: s?.planId || "",
          latestSubscriptionExpiresAt: s?.expiresAt ? new Date(s.expiresAt).toISOString() : "",
        };
      });
      const csv = [Object.keys(rows[0] || { telegramId: "" }).join(","), ...rows.map(r => Object.values(r).map(v => `\"${String(v).replace(/\"/g, '\"\"')}\"`).join(","))].join("\\n");
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", "attachment; filename=subscribers.csv");
      res.send(csv);
    } catch (e) {
      res.status(500).json({ error: "Failed to export subscribers" });
    }
  });

  app.post("/api/users/:telegramId/saved/:vacancyId", async (req, res) => {
    try {
      const user = await storage.getUserByTelegramId(req.params.telegramId);
      if (!user) return res.status(404).json({ error: "Not found" });
      if (user.planId !== "pro" || !user.planExpiresAt || new Date(user.planExpiresAt) < new Date()) {
        return res.status(403).json({ error: "Pro plan required to save vacancies" });
      }
      await storage.saveVacancy(user.id, parseInt(req.params.vacancyId));
      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: "Failed to save" });
    }
  });

  app.delete("/api/users/:telegramId/saved/:vacancyId", async (req, res) => {
    try {
      const user = await storage.getUserByTelegramId(req.params.telegramId);
      if (!user) return res.status(404).json({ error: "Not found" });
      await storage.unsaveVacancy(user.id, parseInt(req.params.vacancyId));
      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: "Failed to unsave" });
    }
  });

  app.get("/api/users/:telegramId/saved", async (req, res) => {
    try {
      const user = await storage.getUserByTelegramId(req.params.telegramId);
      if (!user) return res.status(404).json({ error: "Not found" });
      const saved = await storage.getSavedVacancies(user.id);
      res.json(saved);
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch saved" });
    }
  });

  app.get("/api/users/:telegramId/saved/:vacancyId", async (req, res) => {
    try {
      const user = await storage.getUserByTelegramId(req.params.telegramId);
      if (!user) return res.status(404).json({ error: "Not found" });
      const isSaved = await storage.isVacancySaved(user.id, parseInt(req.params.vacancyId));
      res.json({ isSaved });
    } catch (e) {
      res.status(500).json({ error: "Failed to check saved" });
    }
  });

  app.get("/api/users/:telegramId/referral", async (req, res) => {
    try {
      const user = await storage.getUserByTelegramId(req.params.telegramId);
      if (!user) return res.status(404).json({ error: "User not found" });
      const referralCode = await storage.generateReferralCode(user.id);
      const stats = await storage.getReferralStats(user.id);
      const referralLink = `https://t.me/VacaBota_bot?start=${referralCode}`;
      res.json({ referralCode, referralLink, ...stats });
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch referral data" });
    }
  });

  app.get("/api/channels", async (_req, res) => {
    try {
      const allChannels = await storage.getAllChannels();
      res.json(allChannels);
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch channels" });
    }
  });

  app.post("/api/channels", async (req, res) => {
    try {
      const { channelId, channelName, channelUsername, category } = req.body;
      if (!channelId || !channelName) return res.status(400).json({ error: "channelId and channelName required" });

      const existing = await storage.getChannelById(channelId);
      if (existing) return res.status(409).json({ error: "Channel already exists" });

      const channel = await storage.createChannel({
        channelId,
        channelName,
        channelUsername: channelUsername || null,
        category: category || "other",
        isActive: true,
        lastParsedMessageId: 0,
      });
      res.json(channel);
    } catch (e) {
      res.status(500).json({ error: "Failed to add channel" });
    }
  });

  app.patch("/api/channels/:channelId", async (req, res) => {
    try {
      const { isActive, category } = req.body;
      const updates: any = {};
      if (typeof isActive === "boolean") updates.isActive = isActive;
      if (category) updates.category = category;
      const channel = await storage.updateChannel(req.params.channelId, updates);
      res.json(channel);
    } catch (e) {
      res.status(500).json({ error: "Failed to update channel" });
    }
  });

  app.delete("/api/channels/:channelId", async (req, res) => {
    try {
      await storage.deleteChannel(req.params.channelId);
      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: "Failed to delete channel" });
    }
  });

  app.get("/api/parsing/stats", async (_req, res) => {
    try {
      const stats = await getParsingStats();
      res.json(stats);
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch stats" });
    }
  });

  app.post("/api/webhook/telegram", async (req, res) => {
    res.json({ ok: true });

    const update = req.body;
    try {
      if (update.channel_post) {
        const post = update.channel_post;
        const chat = post.chat;
        const text = post.text || post.caption || "";

        if (text && chat.type === "channel") {
          // On dev: skip local notifications (real users live in production DB)
          const isDevEnv = process.env.NODE_ENV !== "production";
          const result = await processIncomingMessage(
            String(chat.id),
            chat.title || "Unknown Channel",
            chat.username || null,
            post.message_id,
            text,
            isDevEnv,
          );
          console.log(`[Parser] Channel ${chat.title}: ${result.isSpam ? "SPAM" : result.created ? "NEW VACANCY" : "SKIPPED"} — ${result.reason || ""}`);

          if (result.created && isDevEnv) {
            forwardEventToProduction({
              type: "message",
              data: {
                channelId: String(chat.id),
                channelName: chat.title || "Unknown Channel",
                channelUsername: chat.username || null,
                messageId: post.message_id,
                text,
                skipNotify: false,
              },
            }).catch(() => {});
          }
        }
        return;
      }

      await handleBotUpdate(update);
    } catch (e) {
      console.error("[Webhook error]", e);
    }
  });

  app.post("/api/parsing/test-spam", async (req, res) => {
    try {
      const { text } = req.body;
      if (!text) return res.status(400).json({ error: "text required" });

      const spamResult = checkSpam(text);
      const isVacancy = isVacancyPost(text);

      res.json({
        ...spamResult,
        isVacancy,
      });
    } catch (e) {
      res.status(500).json({ error: "Failed to test" });
    }
  });

  app.get("/api/channels/:channelId/messages", async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 20;
      const messages = await storage.getRecentParsedMessages(req.params.channelId, limit);
      res.json(messages);
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch messages" });
    }
  });

  const INTERNAL_KEY = process.env.PYROGRAM_INTERNAL_KEY;

  function checkInternalKey(req: any, res: any): boolean {
    const key = req.headers["x-internal-key"];
    if (!INTERNAL_KEY || key !== INTERNAL_KEY) {
      res.status(401).json({ error: "Unauthorized" });
      return false;
    }
    return true;
  }

  async function forwardEventToProduction(body: any): Promise<void> {
    const prodUrl = process.env.WEBAPP_URL;
    const internalKey = process.env.PYROGRAM_INTERNAL_KEY;
    if (!prodUrl || !internalKey) return;
    try {
      const resp = await fetch(`${prodUrl}/api/pyrogram/event`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Internal-Key": internalKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
      console.log(`[Forward] Production sync: ${resp.status}`);
    } catch (e: any) {
      console.warn(`[Forward] Production sync failed: ${e.message}`);
    }
  }

  app.post("/api/pyrogram/event", async (req, res) => {
    if (!checkInternalKey(req, res)) return;
    try {
      const { type, data } = req.body;

      if (type === "status") {
        console.log(`[Pyrogram] Connected: ${data.name} (ID: ${data.userId})`);
        return res.json({ ok: true });
      }

      if (type === "message") {
        const { channelId, channelName, channelUsername, messageId, text, skipNotify, messageAuthor } = data;
        // On dev: always skip local notifications — real users are in production DB.
        // On production: respect the skipNotify flag from the caller.
        const isDevEnv = process.env.NODE_ENV !== "production";
        const effectiveSkipNotify = isDevEnv ? true : (skipNotify === true);
        const result = await processIncomingMessage(channelId, channelName, channelUsername || null, messageId, text, effectiveSkipNotify, messageAuthor || null);

        // Forward new vacancies from dev to production (with notifications enabled)
        if (result.created && isDevEnv && !skipNotify) {
          forwardEventToProduction({
            type: "message",
            data: { channelId, channelName, channelUsername, messageId, text, skipNotify: false, messageAuthor },
          }).catch(() => {});
        }

        return res.json({ ok: true, result });
      }

      res.json({ ok: true });
    } catch (e) {
      console.error("[Pyrogram] Event handler error:", e);
      res.status(500).json({ error: "Event processing failed" });
    }
  });

  app.post("/api/pyrogram/sync-to-production", async (req, res) => {
    if (!checkInternalKey(req, res)) return;
    if (process.env.NODE_ENV === "production") return res.json({ ok: true, message: "Already production" });
    try {
      const allVacancies = await storage.getVacancies({ limit: 100 });
      const prodUrl = process.env.WEBAPP_URL;
      const internalKey = process.env.PYROGRAM_INTERNAL_KEY;
      if (!prodUrl || !internalKey) return res.status(400).json({ error: "WEBAPP_URL or PYROGRAM_INTERNAL_KEY not set" });

      let synced = 0;
      for (const v of allVacancies) {
        if (!v.sourceChannel || v.sourceChannel === "seed" || v.sourceChannel === "admin") continue;
        const messages = await storage.getRecentParsedMessages(v.sourceChannel, 100);
        const pm = messages.find(m => m.vacancyId === v.id);
        if (!pm) continue;

        try {
          const resp = await fetch(`${prodUrl}/api/pyrogram/event`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Internal-Key": internalKey },
            body: JSON.stringify({
              type: "message",
              data: {
                channelId: v.sourceChannel,
                channelName: pm.channelId,
                channelUsername: null,
                messageId: pm.messageId,
                text: pm.rawText,
                skipNotify: true,
              },
            }),
            signal: AbortSignal.timeout(15000),
          });
          if (resp.ok) synced++;
        } catch (e: any) {
          console.warn(`[Sync] Failed for vacancy #${v.id}: ${e.message}`);
        }
      }

      res.json({ ok: true, synced, total: allVacancies.length });
    } catch (e) {
      res.status(500).json({ error: "Sync failed" });
    }
  });

  app.post("/api/pyrogram/seed-channels", async (req, res) => {
    try {
      const { telegramId } = req.body;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });
      const user = await storage.getUserByTelegramId(String(telegramId));
      if (!user?.isAdmin) return res.status(403).json({ error: "Admin required" });
      seedPopularChannels().catch(e => console.error("[SeedChannels]", e));
      res.json({ ok: true, message: "Seeding started in background" });
    } catch (e) {
      res.status(500).json({ error: "Failed to seed" });
    }
  });

  app.get("/api/pyrogram-channels", async (req, res) => {
    const key = req.headers["x-internal-key"];
    if (!key || key !== process.env.PYROGRAM_INTERNAL_KEY) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    try {
      const channels = await storage.getAllChannels();
      const active = channels.filter(c => c.isActive);
      res.json({ channels: active.map(c => ({ id: c.channelId, username: c.channelUsername, name: c.channelName })) });
    } catch {
      res.status(500).json({ error: "Failed" });
    }
  });

  app.post("/api/pyrogram/join-channels", async (req, res) => {
    try {
      const { telegramId } = req.body;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });
      const user = await storage.getUserByTelegramId(String(telegramId));
      if (!user?.isAdmin) return res.status(403).json({ error: "Admin required" });
      const channels = await storage.getAllChannels();
      const active = channels.filter(c => c.isActive);
      res.json({
        ok: true,
        tracked: active.length,
        note: "Боты не могут сами вступать в каналы. Добавьте @VacaBota_bot вручную в каждый канал как участника или администратора.",
        channels: active.map(c => ({ username: c.channelUsername, name: c.channelName })),
      });
    } catch {
      res.status(500).json({ error: "Failed" });
    }
  });

  app.get("/api/pyrogram/status", async (req, res) => {
    try {
      const { telegramId } = req.query;
      if (telegramId) {
        const user = await storage.getUserByTelegramId(String(telegramId));
        if (!user?.isAdmin) return res.status(403).json({ error: "Admin required" });
      }
      res.json({ running: true, channels: await storage.getAllChannelsWithVacancyCounts() });
    } catch (e) {
      res.status(500).json({ error: "Failed to get status" });
    }
  });

  app.post("/api/pyrogram/channels", async (req, res) => {
    try {
      const { telegramId, channelId, channelName, channelUsername, category } = req.body;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });

      const user = await storage.getUserByTelegramId(String(telegramId));
      if (!user?.isAdmin) return res.status(403).json({ error: "Admin required" });

      if (!channelId || !channelName) return res.status(400).json({ error: "channelId and channelName required" });

      const existing = await storage.getChannelById(String(channelId));
      if (existing) {
        const updated = await storage.updateChannel(String(channelId), { isActive: true, channelName, channelUsername });
        return res.json(updated);
      }

      const channel = await storage.createChannel({
        channelId: String(channelId),
        channelName,
        channelUsername: channelUsername || null,
        category: category || "other",
        isActive: true,
        lastParsedMessageId: 0,
      });
      res.json(channel);
    } catch (e) {
      res.status(500).json({ error: "Failed to add channel" });
    }
  });

  app.delete("/api/pyrogram/channels/:channelId", async (req, res) => {
    try {
      const telegramId = req.body?.telegramId ?? req.query?.telegramId;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });

      const user = await storage.getUserByTelegramId(String(telegramId));
      if (!user?.isAdmin) return res.status(403).json({ error: "Нет прав администратора" });

      const channelId = decodeURIComponent(req.params.channelId);
      await storage.deleteChannel(channelId);
      res.json({ ok: true });
    } catch (e) {
      console.error("[API] Delete channel error:", e);
      res.status(500).json({ error: "Не удалось удалить канал" });
    }
  });

  app.patch("/api/pyrogram/channels/:channelId", async (req, res) => {
    try {
      const { telegramId, isActive } = req.body;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });

      const user = await storage.getUserByTelegramId(String(telegramId));
      if (!user?.isAdmin) return res.status(403).json({ error: "Нет прав администратора" });

      const channelId = decodeURIComponent(req.params.channelId);
      const result = await storage.updateChannel(channelId, { isActive: Boolean(isActive) });
      if (!result) {
        return res.status(404).json({ error: `Канал не найден: ${channelId}` });
      }
      res.json(result);
    } catch (e) {
      console.error("[API] Toggle channel error:", e);
      res.status(500).json({ error: "Не удалось изменить статус канала" });
    }
  });

  app.post("/api/vacancies", async (req, res) => {
    try {
      const { telegramId, title, company, salary, category, experience, location, description, requirements, contactEmail, contactTelegram, isRemote, isPremium } = req.body;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });

      const user = await storage.getUserByTelegramId(String(telegramId));
      if (!user?.isAdmin) return res.status(403).json({ error: "Admin access required" });

      if (!title || !company || !category || !location) {
        return res.status(400).json({ error: "title, company, category, location required" });
      }

      const vacancy = await storage.createVacancy({
        title,
        company,
        salary: salary || null,
        category,
        employment: "Полная занятость",
        experience: experience || "не указан",
        location,
        description: description || "",
        requirements: requirements || "",
        contactEmail: contactEmail || null,
        contactTelegram: contactTelegram || null,
        isRemote: isRemote === true,
        isPremium: isPremium === true,
        isActive: true,
        sourceChannel: "admin",
        sourceMessageId: null,
      });

      console.log(`[Admin] Vacancy created by ${user.username}: "${title}" (#${vacancy.id})`);
      res.json(vacancy);
    } catch (e) {
      console.error("[API] Create vacancy error:", e);
      res.status(500).json({ error: "Failed to create vacancy" });
    }
  });

  app.get("/api/admin/bot-balance", async (req, res) => {
    try {
      const { telegramId } = req.query;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });
      const user = await storage.getUserByTelegramId(String(telegramId));
      if (!user?.isAdmin) return res.status(403).json({ error: "Admin access required" });
      const balance = await getBotStarBalance();
      res.json(balance);
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch balance" });
    }
  });

  app.get("/api/admin/stars-revenue", async (req, res) => {
    try {
      const { telegramId } = req.query;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });
      const user = await storage.getUserByTelegramId(String(telegramId));
      if (!user?.isAdmin) return res.status(403).json({ error: "Admin access required" });
      const revenue = await storage.getStarsRevenue();
      res.json(revenue);
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch revenue" });
    }
  });

  app.get("/api/maintenance", (_req, res) => {
    res.json({ enabled: isMaintenanceEnabled(), message: MAINTENANCE_MESSAGE });
  });

  app.post("/api/maintenance", async (req, res) => {
    try {
      const { telegramId, enabled } = req.body;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });

      const user = await storage.getUserByTelegramId(String(telegramId));
      if (!user?.isAdmin) return res.status(403).json({ error: "Admin access required" });

      toggleMaintenance(Boolean(enabled));
      console.log(`[Maintenance] ${enabled ? "ENABLED" : "DISABLED"} by ${user.username || telegramId}`);
      res.json({ enabled: isMaintenanceEnabled(), message: MAINTENANCE_MESSAGE });
    } catch (e) {
      res.status(500).json({ error: "Failed to toggle maintenance" });
    }
  });

  const aiRateLimits = new Map<string, { count: number; resetAt: number }>();
  const AI_RATE_LIMIT = 20;
  const AI_RATE_WINDOW_MS = 60 * 60 * 1000;

  app.post("/api/ai/chat", async (req, res) => {
    try {
      const { telegramId, messages } = req.body;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });
      if (!messages || !Array.isArray(messages) || messages.length === 0) {
        return res.status(400).json({ error: "messages required" });
      }

      const user = await storage.getUserByTelegramId(String(telegramId));
      if (!user) return res.status(404).json({ error: "User not found" });

      const ADMIN_TELEGRAM_IDS = ["7085470065"];
      const isAdmin = ADMIN_TELEGRAM_IDS.includes(String(telegramId)) || user.isAdmin;
      const hasProAccess = isAdmin || (
        user.planId === "pro" &&
        user.planExpiresAt &&
        new Date(user.planExpiresAt) > new Date()
      );

      if (!hasProAccess) {
        return res.status(403).json({ error: "PRO plan required" });
      }

      const now = Date.now();
      const userKey = String(telegramId);
      const rateEntry = aiRateLimits.get(userKey);
      if (rateEntry && rateEntry.resetAt > now) {
        if (rateEntry.count >= AI_RATE_LIMIT) {
          const minutesLeft = Math.ceil((rateEntry.resetAt - now) / 60000);
          return res.status(429).json({ error: `Лимит запросов исчерпан. Попробуйте через ${minutesLeft} мин.` });
        }
        rateEntry.count++;
      } else {
        aiRateLimits.set(userKey, { count: 1, resetAt: now + AI_RATE_WINDOW_MS });
      }

      const apiKey = process.env.NEAR_AI_API_KEY || process.env.AI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "AI service not configured" });
      }

      // Extract last user message for vacancy search
      const lastUserMsg = [...messages].reverse().find((m: any) => m.role === "user");
      const lastUserText = lastUserMsg ? String(lastUserMsg.content) : "";

      // Detect if user is asking about vacancies
      const vacancyKeywords = ["вакансии", "вакансию", "вакансия", "работа", "работу", "работе", "работы", "найди", "покажи", "ищу", "подбери", "предложи", "есть ли", "vacancy", "job", "джуниор", "junior", "senior", "разработчик", "менеджер", "дизайнер", "маркетолог", "программист", "аналитик", "smm", "удалённо", "remote", "оффер"];
      const isVacancyQuery = vacancyKeywords.some(kw => lastUserText.toLowerCase().includes(kw));

      let vacancyContext = "";
      if (isVacancyQuery) {
        try {
          // Extract search keyword from the user's message (first meaningful words)
          const searchWords = lastUserText.replace(/[^\w\sа-яёА-ЯЁ]/gi, " ").split(/\s+/).filter(w => w.length > 3 && !["мне", "меня", "нужны", "нужно", "нужна", "дай", "хочу", "этот", "этом", "этой", "этого", "боте", "этом", "буду"].includes(w.toLowerCase())).slice(0, 3).join(" ");

          const [searchResults, recentResults] = await Promise.all([
            searchWords ? storage.getVacancies({ search: searchWords, limit: 8 }) : Promise.resolve([]),
            storage.getVacancies({ limit: 10 }),
          ]);

          // Merge and deduplicate
          const seen = new Set<number>();
          const allVacancies = [...searchResults, ...recentResults].filter(v => {
            if (seen.has(v.id)) return false;
            seen.add(v.id);
            return true;
          }).slice(0, 12);

          if (allVacancies.length > 0) {
            const formatted = allVacancies.map((v, i) => {
              const salary = v.salary || "не указана";
              const location = v.isRemote ? "Удалённо" : (v.location || "не указано");
              const contact = v.contactTelegram ? `Контакт: ${v.contactTelegram}` : (v.contactEmail ? `Email: ${v.contactEmail}` : "");
              return `${i + 1}. **${v.title}**\n   Компания: ${v.company || "не указана"} | Локация: ${location} | Зарплата: ${salary}\n   ${v.description ? v.description.slice(0, 200) + (v.description.length > 200 ? "..." : "") : ""}\n   ${contact}`;
            }).join("\n\n");

            vacancyContext = `\n\n📋 АКТУАЛЬНЫЕ ВАКАНСИИ В БАЗЕ VACABOT (всего найдено: ${allVacancies.length}):\n\n${formatted}\n\nИспользуй эти вакансии в своих ответах когда пользователь спрашивает о работе. Называй конкретные вакансии из списка выше.`;
          }
        } catch (err) {
          console.error("[AI] Failed to fetch vacancies for context:", err);
        }
      }

      const systemPrompt = `Ты — VacaBot AI, умный карьерный ассистент внутри Telegram Mini App для поиска вакансий. Ты помогаешь пользователям:
- Составлять и улучшать резюме
- Готовиться к собеседованиям
- Анализировать вакансии и подбирать подходящие
- Писать сопроводительные письма
- Давать карьерные советы и рекомендации
- Оценивать уровень зарплат на рынке
- Находить подходящие вакансии из базы данных бота

Отвечай на русском языке. Будь конкретным, полезным и дружелюбным. Давай структурированные ответы с примерами когда уместно. Не используй Markdown-заголовки (#), вместо этого выделяй структуру через эмодзи и жирный текст.${vacancyContext}`;

      const apiMessages = [
        { role: "system", content: systemPrompt },
        ...messages.slice(-20).map((m: any) => ({
          role: m.role === "user" ? "user" : "assistant",
          content: String(m.content).slice(0, 4000),
        })),
      ];

      const response = await fetch("https://cloud-api.near.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "deepseek-ai/DeepSeek-V3.1",
          messages: apiMessages,
          max_tokens: 2000,
          temperature: 0.7,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error("[AI] cloud.near.ai error:", response.status, errorText);
        let userMsg = "AI service error";
        try {
          const errJson = JSON.parse(errorText);
          if (errJson.detail) userMsg = errJson.detail;
          else if (errJson.error?.message) userMsg = errJson.error.message;
        } catch {}
        return res.status(502).json({ error: userMsg });
      }

      const data = await response.json();
      const aiMessage = data.choices?.[0]?.message?.content || "Извините, не удалось получить ответ.";

      res.json({ message: aiMessage });
    } catch (e) {
      console.error("[AI] Chat error:", e);
      res.status(500).json({ error: "AI service error" });
    }
  });

  return httpServer;
}
