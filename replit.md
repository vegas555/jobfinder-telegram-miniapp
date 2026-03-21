# VacaBot — Telegram Mini App

A Telegram Mini App for job searching with subscription plans paid via Telegram Stars. Parses Telegram channels for vacancies with built-in spam filtering.

## Architecture

**Frontend:** React + TypeScript + Tailwind CSS + shadcn/ui  
**Backend:** Express.js + Drizzle ORM  
**Database:** PostgreSQL (Replit built-in)  
**Payments:** Telegram Stars (native Telegram payment system)  
**Parsing:** Channel message parser with spam filter via Telegram Bot API webhook

## Features

- **Home page** — categories, featured vacancies, remote work section
- **Vacancies** — searchable, filterable job listings with category/remote filters
- **Vacancy Detail** — full job description with contact info (gated by subscription)
- **Plans** — 3 subscription tiers paid via Telegram Stars
- **AI Assistant** — AI career assistant powered by NEAR AI (Pro plan only)
- **Saved** — bookmark vacancies (Pro plan only)
- **Profile** — user info, current plan, payment history
- **Channel Parsing** — auto-parse Telegram channels for vacancy posts
- **Spam Filter** — filters spam, ads, and non-vacancy content
- **Referral Program** — unique referral link per user; when a referred friend pays any plan, the referrer gets 2 days of that same plan free

## Subscription Plans

| Plan     | Stars | Period  | Features |
|----------|-------|---------|----------|
| Free     | 0     | —       | 3 vacancies/day, no contacts |
| Basic    | 250   | 7 days  | Unlimited view + contacts |
| Pro      | 1300  | 30 days | Basic + AI assistant + alerts + save vacancies |

## Channel Parsing & Spam Filter

### How it works
1. Bot is added to Telegram channels as admin
2. New messages arrive via webhook (`POST /api/webhook/telegram`)
3. Spam filter checks for: keywords, suspicious URLs, excessive caps/emoji, duplicates
4. Valid vacancy posts are parsed: title, company, salary, location, requirements, contacts
5. Category is auto-detected from content
6. Vacancy is saved to database

### Spam filter rules
- Blocks gambling, MLM, adult content keywords
- Filters suspicious shortened URLs (bit.ly, etc.)
- Rejects excessive caps (>60%) or emojis
- Catches repeated characters and too many phone numbers
- Minimum text length check (30 chars)

## Telegram Integration

- **WebApp SDK** — loaded via `<script src="https://telegram.org/js/telegram-web-app.js">`
- **Stars Payment** — via `tg.openInvoice()` callback
- **Webhook** — `POST /api/webhook/telegram` for channel message parsing
- **User Auth** — via `initDataUnsafe.user` (falls back to demo user in browser)

## Project Structure

```
client/src/
  pages/
    Home.tsx         — Main page with categories & featured listings
    Vacancies.tsx    — Searchable vacancy list with filters
    VacancyDetail.tsx — Vacancy details + contacts (paid access)
    Plans.tsx        — Telegram Stars subscription plans (3 tiers)
    Profile.tsx      — User profile + plan info + payment history
    Saved.tsx        — Saved vacancies (Pro feature)
  components/
    BottomNav.tsx    — Mobile bottom navigation
    VacancyCard.tsx  — Reusable vacancy card component
  hooks/
    use-telegram.ts  — Telegram WebApp SDK hook
  lib/
    telegram-context.tsx — User auth context via Telegram
server/
  routes.ts          — REST API endpoints + webhook
  storage.ts         — Database storage layer (Drizzle ORM)
  spam-filter.ts     — Spam detection, vacancy parsing, category detection
  channel-parser.ts  — Telegram channel message processor
shared/
  schema.ts          — Drizzle schema + types + PLANS + CATEGORIES constants
```

## API Endpoints

### Vacancies
- `GET /api/vacancies` — List vacancies with filters
- `GET /api/vacancies/:id` — Get vacancy details

### Auth & Users
- `POST /api/auth/telegram` — Authenticate Telegram user
- `GET /api/users/:telegramId` — Get user info
- `GET /api/users/:telegramId/saved` — Get saved vacancies
- `POST /api/users/:telegramId/saved/:vacancyId` — Save a vacancy
- `DELETE /api/users/:telegramId/saved/:vacancyId` — Unsave a vacancy

### Subscriptions
- `POST /api/subscriptions/create-invoice` — Create Stars payment invoice
- `POST /api/subscriptions/confirm` — Confirm successful payment
- `GET /api/users/:telegramId/subscriptions` — Payment history

### AI Assistant
- `POST /api/ai/chat` — Chat with AI career assistant (Pro plan only, 20 requests/hour limit)

### Channels & Parsing
- `GET /api/channels` — List all channels
- `POST /api/channels` — Add channel to parse
- `PATCH /api/channels/:channelId` — Update channel (toggle active, change category)
- `DELETE /api/channels/:channelId` — Remove channel
- `GET /api/channels/:channelId/messages` — Recent parsed messages
- `GET /api/parsing/stats` — Parsing statistics
- `POST /api/parsing/test-spam` — Test spam filter on text
- `POST /api/webhook/telegram` — Telegram Bot webhook for channel posts

## Admin Users

The following users have been granted full admin access and Pro plan (unlimited access):
- **@alexastin** — Full access + Admin rights + Pro plan active until 2099

Admin users have:
- Access to all vacancies and contacts
- Pro plan features (save, alerts) permanently unlocked
- Admin rights for future admin panel features
- Telegram ID: `alexastin_admin`

## Bot Integration (server/bot.ts)

Full Telegram Bot functionality integrated:

### Commands
- `/start` — Welcome message with Mini App button; supports deep-link `/start vacancy_ID`
- `/help` — List of all commands and plan descriptions
- `/vacancies` — Last 5 vacancies with inline "Open vacancy" buttons
- `/plans` — Plan descriptions with Mini App link for payment
- `/profile` — User's current plan, expiry, Stars spent

### Payments (Telegram Stars)
- `createInvoiceLink(planId, subscriptionId)` — Creates a real Telegram invoice using Bot API (`createInvoiceLink` with `currency: "XTR"`)
- `pre_checkout_query` — Auto-approved within 10 seconds
- `successful_payment` — Automatically updates user plan in database, sends confirmation message

### Notifications
- `notifyProUsers(vacancy)` — Sent to all active Pro users when a new vacancy is parsed from a channel
- Called automatically from `channel-parser.ts` after each successful vacancy creation

### Bot Setup (auto on server start)
- `setWebhook` → `/api/webhook/telegram`
- `setMyCommands` → 5 commands visible in Telegram
- `setChatMenuButton` → "🔍 VacaBot" button opens the Mini App directly

### Webhook Flow
1. `channel_post` → channel-parser → spam filter → save vacancy → notify Pro users
2. `message` → handleBotUpdate → route by command
3. `pre_checkout_query` → answerPreCheckoutQuery (ok: true)
4. `successful_payment` → updateSubscriptionStatus + updateUser plan

## Maintenance Mode

- `server/maintenance.ts`: in-memory toggle with `isMaintenanceEnabled()`, `toggleMaintenance()`, `MAINTENANCE_MESSAGE`
- `GET /api/maintenance` → public endpoint returning `{ enabled, message }`
- `POST /api/maintenance` → admin-only toggle (verifies `isAdmin` in DB by telegramId)
- Bot (`server/bot.ts`): checks maintenance before processing commands; sends 🔧 message to non-admins; admins bypass
- Frontend (`client/src/App.tsx`): full-screen `MaintenanceOverlay` shown to non-admin users (polls every 30s); admins see the app normally
- Admin panel (`client/src/pages/Profile.tsx`): amber-bordered "Панель администратора" section with a Switch toggle; visible only to `isAdmin=true` users

## Pyrogram Integration

### Architecture
- `pyrogram_service/main.py` — entry point, reads env vars, configures graceful shutdown
- `pyrogram_service/client.py` — `VacaBotClient`: connects via MTProto **as the bot** (using `TELEGRAM_BOT_TOKEN`), listens for channel posts, POSTs them to Express
- Express internal route `POST /api/pyrogram/event` authenticated with `X-Internal-Key: PYROGRAM_INTERNAL_KEY`
- When a channel post arrives → runs through existing spam filter + vacancy parser → saves to DB → notifies Pro users

### Workflows
- **Start application** — Node.js Express + Vite on port 5000
- **Pyrogram Service** — `python3 pyrogram_service/main.py` (console mode, auto-starts)

### Required Env Vars
- `TELEGRAM_API_ID` — from https://my.telegram.org
- `TELEGRAM_API_HASH` — from https://my.telegram.org
- `TELEGRAM_BOT_TOKEN` — bot token from @BotFather (reused for Pyrogram MTProto session)
- `PYROGRAM_INTERNAL_KEY` — random hex key auto-generated and stored as env var

### Channel Management API (admin-only, require telegramId of admin)
- `GET /api/pyrogram/status?telegramId=X` — list all channels + connection status
- `POST /api/pyrogram/channels` — add new channel `{ channelId, channelName, channelUsername, category }`
- `PATCH /api/pyrogram/channels/:id` — toggle `{ isActive }`
- `DELETE /api/pyrogram/channels/:id` — remove channel

### Admin UI (Profile page)
- "Pyrogram — каналы" section in amber admin panel
- Add channel form (Channel ID, name, username)
- Per-channel on/off switch + delete button
- Message stats (totalParsed, totalSpamFiltered)
- Tip: use @userinfobot to find Channel IDs

### Important: Bot as Channel Listener
The bot must be added as a member (or admin) to channels you want to monitor. Pyrogram uses MTProto (not webhook) to receive updates directly — this gives ~instant delivery vs webhook polling. The same bot token is used for both the Telegram Bot API webhook AND the Pyrogram MTProto connection.

## Dev ↔ Production Database Sync

Replit uses **separate PostgreSQL databases** for development and production. The Channel Listener and Pyrogram Service run only in dev. To keep production in sync:

- **Auto-forward**: When dev server processes a new vacancy (via `/api/pyrogram/event` or webhook `channel_post`), it automatically forwards the raw message to the production server at `WEBAPP_URL/api/pyrogram/event` with `skipNotify: true` (prevents duplicate bot notifications)
- **Manual sync**: `POST /api/pyrogram/sync-to-production` (requires `X-Internal-Key`) — replays all existing parsed messages to production
- **Seed cleanup**: Production server runs `cleanupSeedVacancies()` on startup to remove any leftover seed/demo data
- **Admin users sync**: Admin users and Pro plans need to be set in BOTH databases separately (they share the same `DATABASE_URL` secret but different DB instances)

## Setup for Production

1. Create a bot via @BotFather
2. Set Web App URL to the deployed Replit URL
3. Configure Stars payments: @BotFather → Payments → Telegram Stars
4. Set webhook: `https://api.telegram.org/bot<TOKEN>/setWebhook?url=<REPLIT_URL>/api/webhook/telegram`
5. Add bot to vacancy channels as admin
