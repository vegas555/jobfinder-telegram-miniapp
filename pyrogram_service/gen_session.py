"""
VacaBot — Генератор строки сессии с диагностикой
Запускать ЛОКАЛЬНО: python3 pyrogram_service/gen_session.py
"""
import asyncio
import sys
import os

# Force stdin from terminal even when script is piped (fixes Mac heredoc issue)
try:
    sys.stdin = open("/dev/tty")
except OSError:
    pass


async def main():
    try:
        from pyrogram import Client
        from pyrogram.errors import (
            PhoneNumberInvalid, PhoneNumberBanned, PhoneCodeInvalid,
            PhoneCodeExpired, SessionPasswordNeeded, FloodWait,
            PhoneNumberFlood, PhoneNumberUnoccupied,
        )
    except ImportError:
        print("Установите: python3 -m pip install pyrogram tgcrypto")
        return

    print("=" * 55)
    print("  VacaBot — Генератор сессии")
    print("=" * 55)

    api_id = input("\nTELEGRAM_API_ID  : ").strip()
    api_hash = input("TELEGRAM_API_HASH : ").strip()

    if not api_id.isdigit():
        print("Ошибка: API_ID должен быть числом")
        return

    phone = input("\nНомер телефона (пример: +79991234567): ").strip()
    if not phone.startswith("+"):
        phone = "+" + phone

    print("\nПодключаемся к Telegram...")

    app = Client(":memory:", api_id=int(api_id), api_hash=api_hash, in_memory=True)

    try:
        await app.connect()
    except Exception as e:
        print(f"Не удалось подключиться: {e}")
        return

    # ── Запросить код ──────────────────────────────────────────────────────────
    sent = None
    try:
        sent = await app.send_code(phone)
        code_type = type(sent.type).__name__.replace("SentCodeType", "")
        print(f"\n✅ Код отправлен! Способ доставки: {code_type}")

        if "App" in code_type:
            print("→ Откройте Telegram на любом устройстве.")
            print("→ Найдите сообщение от контакта «Telegram» (официальный).")
            print("→ Там будет: «Login code: XXXXX» или «Код: XXXXX»")
        elif "Sms" in code_type:
            print("→ Код отправлен по SMS на ваш номер.")
        else:
            print(f"→ Тип: {code_type}")

    except FloodWait as e:
        print(f"\n❌ FloodWait: Telegram заблокировал запросы на {e.value} секунд.")
        print(f"   Подождите {e.value // 60 + 1} мин и попробуйте снова.")
        await app.disconnect()
        return
    except PhoneNumberFlood:
        print("\n❌ Слишком много попыток с этого номера. Попробуйте через 1-2 часа.")
        await app.disconnect()
        return
    except PhoneNumberInvalid:
        print("\n❌ Неверный формат номера. Введите с кодом страны, например +79991234567")
        await app.disconnect()
        return
    except PhoneNumberBanned:
        print("\n❌ Этот номер заблокирован в Telegram.")
        await app.disconnect()
        return
    except PhoneNumberUnoccupied:
        print("\n❌ Этот номер не зарегистрирован в Telegram. Сначала создайте аккаунт.")
        await app.disconnect()
        return
    except Exception as e:
        print(f"\n❌ Ошибка при отправке кода: {type(e).__name__}: {e}")
        await app.disconnect()
        return

    # ── Пере-отправить через SMS если нужно ───────────────────────────────────
    resend = input("\nКод не нашли в приложении? Отправить SMS? (y/n): ").strip().lower()
    if resend == "y":
        try:
            sent = await app.resend_code(phone, sent.phone_code_hash)
            print("→ Код отправлен по SMS.")
        except Exception as e:
            print(f"Не удалось отправить SMS: {e}")

    # ── Ввести код ─────────────────────────────────────────────────────────────
    code = input("\nВведите код из Telegram/SMS: ").strip()

    try:
        await app.sign_in(phone, sent.phone_code_hash, code)

    except SessionPasswordNeeded:
        print("\nВключена двухфакторная аутентификация (2FA).")
        password = input("Введите пароль облака Telegram: ").strip()
        try:
            await app.check_password(password)
        except Exception as e:
            print(f"Неверный пароль: {e}")
            await app.disconnect()
            return

    except PhoneCodeInvalid:
        print("❌ Неверный код. Попробуйте ещё раз.")
        await app.disconnect()
        return
    except PhoneCodeExpired:
        print("❌ Код устарел. Запустите скрипт заново.")
        await app.disconnect()
        return
    except Exception as e:
        print(f"❌ Ошибка входа: {type(e).__name__}: {e}")
        await app.disconnect()
        return

    # ── Экспортировать строку сессии ───────────────────────────────────────────
    me = await app.get_me()
    session_string = await app.export_session_string()
    await app.disconnect()

    print(f"\n✅ Авторизован: {me.first_name} (@{me.username or 'нет username'})")
    print("\n" + "=" * 55)
    print("  Добавьте в Replit → Tools → Secrets:")
    print("  Ключ  : PYROGRAM_SESSION_STRING")
    print("  Значение (вся строка целиком):")
    print("=" * 55)
    print(session_string)
    print("=" * 55)
    print("\nГотово! Запустите 'Channel Listener' в Replit.")


if __name__ == "__main__":
    asyncio.run(main())
