# VacaBot — Telegram Mini App

A Telegram Mini App for job searching with subscription plans paid via Telegram Stars.

## Architecture

**Frontend:** React + TypeScript + Tailwind CSS + shadcn/ui  
**Backend:** Express.js + Drizzle ORM  
**Database:** PostgreSQL (Replit built-in)  
**Payments:** Telegram Stars (native Telegram payment system)

## Features

- **Home page** — categories, featured vacancies, remote work section
- **Vacancies** — searchable, filterable job listings with category/remote filters
- **Vacancy Detail** — full job description with contact info (gated by subscription)
- **Plans** — 4 subscription tiers paid via Telegram Stars
- **Saved** — bookmark vacancies (Pro/Business plans)
- **Profile** — user info, current plan, payment history

## Subscription Plans

| Plan     | Stars | Features |
|----------|-------|----------|
| Free     | 0     | 3 vacancies/day, no contacts |
| Basic    | 250   | Unlimited view + contacts |
| Pro      | 500   | Basic + alerts + save vacancies |
| Business | 1000  | Pro + post 5 vacancies |

## Telegram Integration

- **WebApp SDK** — loaded via `<script src="https://telegram.org/js/telegram-web-app.js">`
- **Stars Payment** — via `tg.openInvoice()` callback
- **User Auth** — via `initDataUnsafe.user` (falls back to demo user in browser)
- **Demo user** — Алексей Иванов (ID: 123456789) when outside Telegram

## Project Structure

```
client/src/
  pages/
    Home.tsx         — Main page with categories & featured listings
    Vacancies.tsx    — Searchable vacancy list with filters
    VacancyDetail.tsx — Vacancy details + contacts (paid access)
    Plans.tsx        — Telegram Stars subscription plans
    Profile.tsx      — User profile + plan info + payment history
    Saved.tsx        — Saved vacancies (Pro+ feature)
  components/
    BottomNav.tsx    — Mobile bottom navigation
    VacancyCard.tsx  — Reusable vacancy card component
  hooks/
    use-telegram.ts  — Telegram WebApp SDK hook
  lib/
    telegram-context.tsx — User auth context via Telegram
server/
  routes.ts    — REST API endpoints
  storage.ts   — Database storage layer (Drizzle ORM)
shared/
  schema.ts    — Drizzle schema + types + PLANS + CATEGORIES constants
```

## API Endpoints

- `GET /api/vacancies` — List vacancies with filters
- `GET /api/vacancies/:id` — Get vacancy details
- `POST /api/auth/telegram` — Authenticate Telegram user
- `POST /api/subscriptions/create-invoice` — Create Stars payment invoice
- `POST /api/subscriptions/confirm` — Confirm successful payment
- `GET /api/users/:telegramId/saved` — Get saved vacancies
- `POST /api/users/:telegramId/saved/:vacancyId` — Save a vacancy
- `DELETE /api/users/:telegramId/saved/:vacancyId` — Unsave a vacancy

## Setup for Production Telegram Bot

1. Create a bot via @BotFather
2. Set Web App URL to the deployed Replit URL
3. Configure Stars payments: @BotFather → Payments → Telegram Stars
4. Set `TELEGRAM_BOT_TOKEN` env variable for webhook handling
