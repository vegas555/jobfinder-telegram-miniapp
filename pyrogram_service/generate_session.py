"""
VacaBot — Генератор новой Pyrogram сессии.
Запустите в Shell: python3 pyrogram_service/generate_session.py

После завершения скопируйте строку сессии и обновите секрет PYROGRAM_SESSION_STRING
в Replit через: Secrets → PYROGRAM_SESSION_STRING → вставьте новую строку.

Затем перезапустите workflow "Channel Listener".
"""

import asyncio
import os
import sys

try:
    from pyrogram import Client
except ImportError:
    print("[ERROR] Pyrogram не установлен. Запустите: pip install pyrogram tgcrypto")
    sys.exit(1)

API_ID = os.environ.get("TELEGRAM_API_ID", "")
API_HASH = os.environ.get("TELEGRAM_API_HASH", "")

if not API_ID or not API_HASH:
    print("[ERROR] Не заданы переменные TELEGRAM_API_ID и/или TELEGRAM_API_HASH")
    print("Убедитесь что они есть в Secrets и перезапустите скрипт.")
    sys.exit(1)

try:
    API_ID_INT = int(API_ID)
except ValueError:
    print(f"[ERROR] TELEGRAM_API_ID должен быть числом, получен: {API_ID!r}")
    sys.exit(1)


async def main():
    print("\n" + "=" * 60)
    print("VacaBot — Генерация новой Pyrogram сессии")
    print("=" * 60)
    print(f"API ID: {API_ID_INT}")
    print(f"API Hash: {API_HASH[:8]}...")
    print()
    print("Сейчас вас попросят ввести номер телефона и код из Telegram.")
    print("Это нужно ТОЛЬКО один раз для создания новой сессии.")
    print()

    async with Client(
        name=":memory:",
        api_id=API_ID_INT,
        api_hash=API_HASH,
    ) as client:
        session_string = await client.export_session_string()

    print()
    print("=" * 60)
    print("✅ НОВАЯ СЕССИЯ СОЗДАНА!")
    print("=" * 60)
    print()
    print("Скопируйте строку ниже и вставьте её в Replit Secrets")
    print("как значение переменной PYROGRAM_SESSION_STRING:")
    print()
    print(session_string)
    print()
    print("=" * 60)
    print("После сохранения секрета:")
    print("1. Нажмите кнопку Restart на workflow 'Channel Listener'")
    print("2. Проверьте логи — должно появиться '✅ Connected as: ...'")
    print("=" * 60)


if __name__ == "__main__":
    asyncio.run(main())
