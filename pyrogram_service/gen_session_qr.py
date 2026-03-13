"""
VacaBot — Генератор сессии через QR-код (MTProto raw API)
Запуск: python3 pyrogram_service/gen_session_qr.py

Не нужен номер телефона! Просто отсканируйте QR через Telegram:
  Telegram → Настройки → Устройства → Привязать устройство
"""
import asyncio
import base64
import os
import sys
import time

try:
    from pyrogram import Client
    from pyrogram.raw import functions, types as raw_types
    from pyrogram.errors import SessionPasswordNeeded
except ImportError:
    print("[ERROR] pip install pyrogram tgcrypto")
    sys.exit(1)

try:
    import qrcode
    HAS_QRCODE = True
except ImportError:
    HAS_QRCODE = False


def token_to_url(token: bytes) -> str:
    encoded = base64.urlsafe_b64encode(token).decode().rstrip("=")
    return f"tg://login?token={encoded}"


def show_qr(url: str):
    print("\n" + "=" * 60)
    print("📱 ОТСКАНИРУЙТЕ QR ЧЕРЕЗ TELEGRAM:")
    print("   Настройки → Устройства → Привязать устройство")
    print("=" * 60)
    if HAS_QRCODE:
        qr = qrcode.QRCode(border=1)
        qr.add_data(url)
        qr.make(fit=True)
        qr.print_ascii(invert=True)
    else:
        print(f"\nQR URL: {url}\n")
        print("Для ASCII QR установите: pip install qrcode")
    print("=" * 60)


async def save_user_to_storage(app, user_id: int):
    """Вручную сохраняем user_id в Pyrogram storage после raw авторизации."""
    try:
        await app.storage.user_id(user_id)
        await app.storage.is_bot(False)
    except Exception as e:
        print(f"  (storage update: {e})")


async def get_me_raw(app):
    """Получаем данные пользователя через raw API."""
    try:
        users = await app.invoke(
            functions.users.GetUsers(id=[raw_types.InputUserSelf()])
        )
        if users:
            return users[0]
    except Exception as e:
        print(f"  (get_me_raw error: {e})")
    return None


async def main():
    api_id_str = os.environ.get("TELEGRAM_API_ID", "").strip()
    api_hash = os.environ.get("TELEGRAM_API_HASH", "").strip()

    if not api_id_str:
        api_id_str = input("TELEGRAM_API_ID  : ").strip()
    if not api_hash:
        api_hash = input("TELEGRAM_API_HASH : ").strip()

    if not api_id_str.isdigit():
        print("❌ API_ID должен быть числом")
        return

    api_id = int(api_id_str)

    print("\nПодключаемся к Telegram...")

    app = Client(
        name=":memory:",
        api_id=api_id,
        api_hash=api_hash,
        in_memory=True,
    )

    authorized_user = None  # будем хранить user из LoginTokenSuccess
    qr_update_event = asyncio.Event()

    @app.on_raw_update()
    async def handle_raw(client, update, users, chats):
        if isinstance(update, raw_types.UpdateLoginToken):
            qr_update_event.set()

    # Только подключаемся (БЕЗ start() — иначе запросит номер телефона!)
    await app.connect()

    # Первичный запрос токена
    result = await app.invoke(
        functions.auth.ExportLoginToken(
            api_id=api_id,
            api_hash=api_hash,
            except_ids=[],
        )
    )

    if not isinstance(result, raw_types.auth.LoginToken):
        print(f"❌ Неожиданный ответ: {type(result)}")
        await app.disconnect()
        return

    show_qr(token_to_url(result.token))
    print(f"\n⏳ Ожидание сканирования... (обновляется каждые 30 сек)")

    deadline = result.expires  # unix timestamp истечения QR

    while True:
        # Ждём либо обновления, либо истечения таймера
        remaining = max(0, deadline - int(time.time()))
        if remaining <= 0:
            remaining = 5

        try:
            await asyncio.wait_for(qr_update_event.wait(), timeout=remaining)
            qr_update_event.clear()
        except asyncio.TimeoutError:
            pass

        # Пробуем принять токен
        try:
            result2 = await app.invoke(
                functions.auth.ExportLoginToken(
                    api_id=api_id,
                    api_hash=api_hash,
                    except_ids=[],
                )
            )

            if isinstance(result2, raw_types.auth.LoginTokenSuccess):
                print("\n✅ QR успешно отсканирован!")
                auth = result2.authorization
                authorized_user = auth.user
                await save_user_to_storage(app, authorized_user.id)
                break

            elif isinstance(result2, raw_types.auth.LoginTokenMigrateTo):
                # Нужно мигрировать на другой DC
                print(f"→ Миграция на DC{result2.dc_id}...")
                result2 = await app.invoke(
                    functions.auth.ImportLoginToken(token=result2.token)
                )
                if isinstance(result2, raw_types.auth.LoginTokenSuccess):
                    print("\n✅ QR успешно отсканирован!")
                    auth = result2.authorization
                    authorized_user = auth.user
                    await save_user_to_storage(app, authorized_user.id)
                    break

            elif isinstance(result2, raw_types.auth.LoginToken):
                # Обновлённый QR (истёк предыдущий)
                deadline = result2.expires
                show_qr(token_to_url(result2.token))
                print(f"⏳ QR обновлён. Ожидание...")

        except SessionPasswordNeeded:
            print("\n🔐 Включена 2FA. Введите пароль облака Telegram:")
            password = input("Пароль: ").strip()
            try:
                await app.check_password(password)
                # После check_password получаем данные через raw
                me_raw = await get_me_raw(app)
                if me_raw:
                    authorized_user = me_raw
                    await save_user_to_storage(app, me_raw.id)
                break
            except Exception as e:
                print(f"❌ Неверный пароль: {e}")
                await app.disconnect()
                return

        except KeyboardInterrupt:
            print("\n🛑 Прервано пользователем")
            await app.disconnect()
            return

        except Exception as e:
            err = str(e)
            if "AUTH_TOKEN_ALREADY_ACCEPTED" in err:
                print("\n✅ QR успешно отсканирован!")
                # Получаем пользователя через raw API
                me_raw = await get_me_raw(app)
                if me_raw:
                    authorized_user = me_raw
                    await save_user_to_storage(app, me_raw.id)
                break
            elif "AUTH_TOKEN_EXPIRED" in err:
                # Запросим новый QR
                try:
                    result3 = await app.invoke(
                        functions.auth.ExportLoginToken(
                            api_id=api_id,
                            api_hash=api_hash,
                            except_ids=[],
                        )
                    )
                    if isinstance(result3, raw_types.auth.LoginToken):
                        deadline = result3.expires
                        show_qr(token_to_url(result3.token))
                        print("⏳ QR обновлён. Ожидание...")
                except Exception:
                    pass
            else:
                print(f"⚠️  {err}")

    # Если нет authorized_user — пробуем получить через raw
    if not authorized_user:
        authorized_user = await get_me_raw(app)

    # Экспортируем сессию
    try:
        session_string = await app.export_session_string()
        await app.disconnect()

        name = ""
        username = ""
        if authorized_user:
            name = getattr(authorized_user, "first_name", "") or ""
            username = getattr(authorized_user, "username", "") or ""

        print(f"\n✅ Авторизован: {name} (@{username or 'нет username'})")
        print("\n" + "=" * 60)
        print("  Добавьте в Replit → Tools → Secrets:")
        print("  Ключ  : PYROGRAM_SESSION_STRING")
        print("  Значение (вся строка ниже целиком):")
        print("=" * 60)
        print(session_string)
        print("=" * 60)
        print("\n✅ Готово! Перезапустите 'Channel Listener' в Replit.")

    except Exception as e:
        print(f"❌ Ошибка экспорта сессии: {e}")
        try:
            await app.disconnect()
        except Exception:
            pass


if __name__ == "__main__":
    asyncio.run(main())
