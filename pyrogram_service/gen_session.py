"""
VacaBot — Генератор строки сессии (запускать ЛОКАЛЬНО, не на Replit!)
=====================================================================
Запуск на своём компьютере:
  pip install pyrogram tgcrypto
  python3 gen_session.py

После успешного входа скрипт выведет строку вида:
  PYROGRAM_SESSION_STRING = BQABc...

Скопируйте её в Secrets Replit как PYROGRAM_SESSION_STRING.
"""

import asyncio
from pyrogram import Client
from pyrogram.types import User


async def main():
    print("=" * 60)
    print("  VacaBot — Генератор сессии Pyrogram")
    print("=" * 60)
    print()

    api_id_str = input("Введите TELEGRAM_API_ID: ").strip()
    api_hash = input("Введите TELEGRAM_API_HASH: ").strip()

    if not api_id_str.isdigit():
        print("Ошибка: API_ID должен быть числом")
        return

    api_id = int(api_id_str)

    print()
    print("Подключаемся к Telegram...")
    print("Код подтверждения придёт в Telegram-приложение (чат с 'Telegram').")
    print()

    async with Client(
        name=":memory:",          # не сохраняем файл — используем StringSession
        api_id=api_id,
        api_hash=api_hash,
        in_memory=True,
    ) as app:
        me: User = await app.get_me()
        session_string = await app.export_session_string()

        print()
        print("=" * 60)
        print(f"  Авторизован как: {me.first_name} (@{me.username or 'нет username'})")
        print("=" * 60)
        print()
        print("Скопируйте строку ниже и добавьте её в Replit Secrets")
        print("как PYROGRAM_SESSION_STRING:")
        print()
        print(f"PYROGRAM_SESSION_STRING = {session_string}")
        print()
        print("Готово! Теперь listener на Replit будет использовать эту сессию.")


if __name__ == "__main__":
    asyncio.run(main())
