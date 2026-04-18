import crypto from "crypto";
import type { Request, Response, NextFunction } from "express";
import { storage } from "../storage";
import type { User } from "@shared/schema";

const MAX_INIT_DATA_AGE_SECONDS = 24 * 60 * 60;

export interface ValidatedTgUser {
  id: string;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  photoUrl?: string | null;
}

export interface AuthedRequest extends Request {
  tgUser?: ValidatedTgUser;
  dbUser?: User;
}

export function validateInitData(
  initData: string,
  botToken: string
): { ok: true; user: ValidatedTgUser; authDate: number } | { ok: false; reason: string } {
  if (!initData) return { ok: false, reason: "empty initData" };
  if (!botToken) return { ok: false, reason: "bot token not configured" };

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return { ok: false, reason: "malformed initData" };
  }

  const hash = params.get("hash");
  if (!hash) return { ok: false, reason: "missing hash" };
  if (!/^[a-f0-9]{64}$/i.test(hash)) return { ok: false, reason: "malformed hash" };
  params.delete("hash");

  // Build data-check-string per Telegram WebApp spec.
  const pairs: string[] = [];
  const keys: string[] = [];
  params.forEach((_v, k) => keys.push(k));
  keys.sort();
  for (const k of keys) {
    pairs.push(`${k}=${params.get(k)}`);
  }
  const dataCheckString = pairs.join("\n");

  const secretKey = crypto
    .createHmac("sha256", "WebAppData")
    .update(botToken)
    .digest();
  const computedHash = crypto
    .createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  const computedBuf = Buffer.from(computedHash, "hex");
  const providedBuf = Buffer.from(hash, "hex");
  if (
    computedBuf.length !== providedBuf.length ||
    computedBuf.length === 0 ||
    !crypto.timingSafeEqual(computedBuf, providedBuf)
  ) {
    return { ok: false, reason: "hash mismatch" };
  }

  const authDateRaw = params.get("auth_date");
  const authDate = authDateRaw ? parseInt(authDateRaw, 10) : 0;
  if (!authDate) return { ok: false, reason: "missing auth_date" };
  const now = Math.floor(Date.now() / 1000);
  if (now - authDate > MAX_INIT_DATA_AGE_SECONDS) {
    return { ok: false, reason: "initData expired" };
  }

  const userJson = params.get("user");
  if (!userJson) return { ok: false, reason: "missing user" };
  let userObj: any;
  try {
    userObj = JSON.parse(userJson);
  } catch {
    return { ok: false, reason: "malformed user json" };
  }
  if (!userObj?.id) return { ok: false, reason: "missing user id" };

  return {
    ok: true,
    authDate,
    user: {
      id: String(userObj.id),
      username: userObj.username ?? null,
      firstName: userObj.first_name ?? null,
      lastName: userObj.last_name ?? null,
      photoUrl: userObj.photo_url ?? null,
    },
  };
}

function isProd(): boolean {
  return process.env.NODE_ENV === "production";
}

function readInitData(req: Request): string {
  const h = req.headers["x-telegram-init-data"];
  if (typeof h === "string") return h;
  if (Array.isArray(h)) return h[0] || "";
  return "";
}

function readFallbackTelegramId(req: Request): string | null {
  const fromQuery = (req.query?.telegramId as string | undefined) || undefined;
  const fromBody = (req.body && (req.body.telegramId as string | number | undefined)) || undefined;
  const v = fromQuery ?? fromBody;
  return v == null ? null : String(v);
}

/**
 * Middleware: identifies the requesting Telegram user.
 * - Production: requires a valid `x-telegram-init-data` header.
 * - Non-production: also accepts the legacy `telegramId` query/body param
 *   so dev workflows (running outside Telegram WebApp) continue to work.
 * Sets `req.tgUser` and `req.dbUser` on success. Responds 401 otherwise.
 */
export async function requireTelegramAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN || "";
  const initData = readInitData(req);

  if (initData) {
    const result = validateInitData(initData, botToken);
    if (result.ok) {
      req.tgUser = result.user;
      const dbUser = await storage.getUserByTelegramId(result.user.id);
      if (dbUser) req.dbUser = dbUser;
      return next();
    }
    if (isProd()) {
      return res.status(401).json({ error: `Auth failed: ${result.reason}` });
    }
    // In dev fall through to legacy fallback below.
  }

  if (!isProd()) {
    const fallbackId = readFallbackTelegramId(req);
    if (fallbackId) {
      const dbUser = await storage.getUserByTelegramId(fallbackId);
      req.tgUser = {
        id: fallbackId,
        username: dbUser?.username ?? null,
        firstName: dbUser?.firstName ?? null,
        lastName: dbUser?.lastName ?? null,
        photoUrl: dbUser?.photoUrl ?? null,
      };
      if (dbUser) req.dbUser = dbUser;
      return next();
    }
  }

  return res.status(401).json({ error: "Telegram authentication required" });
}

/**
 * Middleware: requires an authenticated admin user.
 * Must be chained after `requireTelegramAuth`, but also calls it internally
 * so it can be used standalone.
 */
export async function requireAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
) {
  await requireTelegramAuth(req, res, async (err?: any) => {
    if (err) return next(err);
    if (res.headersSent) return; // requireTelegramAuth already responded
    if (!req.tgUser) {
      return res.status(401).json({ error: "Telegram authentication required" });
    }
    let user = req.dbUser;
    if (!user) {
      user = await storage.getUserByTelegramId(req.tgUser.id);
      if (user) req.dbUser = user;
    }
    if (!user?.isAdmin) {
      return res.status(403).json({ error: "Admin required" });
    }
    return next();
  });
}
