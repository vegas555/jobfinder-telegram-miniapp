import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertUserSchema, insertSubscriptionSchema, PLANS } from "@shared/schema";
import { z } from "zod";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  await storage.seedData();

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
      res.json(vacancy);
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch vacancy" });
    }
  });

  app.post("/api/auth/telegram", async (req, res) => {
    try {
      const { telegramId, username, firstName, lastName, photoUrl } = req.body;
      if (!telegramId) return res.status(400).json({ error: "telegramId required" });

      let user = await storage.getUserByTelegramId(String(telegramId));
      if (!user) {
        user = await storage.createUser({
          telegramId: String(telegramId),
          username: username || null,
          firstName: firstName || null,
          lastName: lastName || null,
          photoUrl: photoUrl || null,
          planId: "free",
        });
      } else {
        user = await storage.updateUser(String(telegramId), {
          username: username || user.username,
          firstName: firstName || user.firstName,
          lastName: lastName || user.lastName,
          photoUrl: photoUrl || user.photoUrl,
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

      const expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + 1);

      const sub = await storage.createSubscription({
        userId,
        planId,
        starsAmount: plan.stars,
        status: "pending",
        expiresAt,
      });

      res.json({
        subscriptionId: sub.id,
        planId,
        planName: plan.name,
        starsAmount: plan.stars,
        title: `VacaBot — ${plan.name}`,
        description: `Подписка на план "${plan.name}" на 1 месяц`,
        payload: JSON.stringify({ subscriptionId: sub.id, planId }),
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
      const expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + 1);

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

  app.post("/api/users/:telegramId/saved/:vacancyId", async (req, res) => {
    try {
      const user = await storage.getUserByTelegramId(req.params.telegramId);
      if (!user) return res.status(404).json({ error: "Not found" });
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

  return httpServer;
}
