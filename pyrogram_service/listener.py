"""
VacaBot — Pyrogram User Listener
Слушает каналы из channels.txt, автоматически вступает в них,
пересылает новые посты в Express-сервер.
Запуск: python3 pyrogram_service/listener.py
Первый запуск: введите номер телефона и код подтверждения.
Последующие запуски: сессия берётся из файла, вход автоматический.
"""

import asyncio
import logging
import os
import sys
import signal
import json
import re
from pathlib import Path

try:
    import aiohttp
    from pyrogram import Client, filters, idle
    from pyrogram.types import Message
    from pyrogram.errors import (
        FloodWait,
        ChannelPrivate,
        ChatAdminRequired,
        UserAlreadyParticipant,
        InviteHashExpired,
        PeerIdInvalid,
        UsernameNotOccupied,
        UsernameInvalid,
        SessionPasswordNeeded,
        PhoneCodeInvalid,
        PhoneCodeExpired,
    )
except ImportError as e:
    print(f"[ERROR] Missing package: {e}")
    print("Run: pip install pyrogram tgcrypto aiohttp")
    sys.exit(1)

# ── Logging ────────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="[%(asctime)s] [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
    handlers=[logging.StreamHandler(sys.stdout)],
)
logger = logging.getLogger("vacabot.listener")

# ── Paths ──────────────────────────────────────────────────────────────────────
BASE_DIR = Path(__file__).parent.parent
SESSION_DIR = Path(__file__).parent / "session"
CHANNELS_FILE = BASE_DIR / "channels.txt"

# ── Config ─────────────────────────────────────────────────────────────────────
RECONNECT_INITIAL_DELAY = 5
RECONNECT_MAX_DELAY = 120
JOIN_DELAY_BETWEEN = 1.5      # seconds between channel joins
MIN_MESSAGE_LENGTH = 30        # ignore very short messages
NOTIFY_TIMEOUT = 10            # seconds for HTTP notify timeout


# ── channels.txt reader ────────────────────────────────────────────────────────
def read_channels() -> list[str]:
    """Read channels from channels.txt. Skip comments and blank lines."""
    if not CHANNELS_FILE.exists():
        logger.warning(f"channels.txt not found at {CHANNELS_FILE}. Create it with one channel per line.")
        return []
    channels: list[str] = []
    with open(CHANNELS_FILE, encoding="utf-8") as f:
        for raw in f:
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            channels.append(line)
    logger.info(f"[Config] Loaded {len(channels)} channel(s) from channels.txt")
    return channels


# ── Join helpers ───────────────────────────────────────────────────────────────
async def try_join(client: Client, channel: str) -> bool:
    """
    Try to join a single channel or follow an invite link.
    Returns True if the client is now a member, False otherwise.
    Never raises — just logs and returns.
    """
    try:
        await client.join_chat(channel)
        logger.info(f"[Join] ✅  Joined: {channel}")
        return True
    except UserAlreadyParticipant:
        logger.info(f"[Join] Already member: {channel}")
        return True
    except FloodWait as e:
        logger.warning(f"[Join] FloodWait {e.value}s for {channel} — waiting...")
        await asyncio.sleep(e.value + 1)
        return await try_join(client, channel)           # retry after flood
    except ChannelPrivate:
        logger.warning(f"[Join] ❌  Private channel (not accessible): {channel}")
        return False
    except InviteHashExpired:
        logger.warning(f"[Join] ❌  Invite link expired: {channel}")
        return False
    except (PeerIdInvalid, UsernameNotOccupied, UsernameInvalid):
        logger.warning(f"[Join] ❌  Not found: {channel}")
        return False
    except ChatAdminRequired:
        logger.warning(f"[Join] ❌  Admin required to join: {channel}")
        return False
    except Exception as e:
        logger.warning(f"[Join] ❌  Unexpected error for {channel}: {e}")
        return False


async def join_all(client: Client, channels: list[str]) -> None:
    """Join every channel in the list sequentially with a small delay."""
    if not channels:
        return
    joined = 0
    for idx, ch in enumerate(channels):
        ok = await try_join(client, ch)
        if ok:
            joined += 1
        if idx < len(channels) - 1:
            await asyncio.sleep(JOIN_DELAY_BETWEEN)
    logger.info(f"[Join] Result: {joined}/{len(channels)} channels accessible")


# ── Express notifier ───────────────────────────────────────────────────────────
_http_session: aiohttp.ClientSession | None = None


async def get_http() -> aiohttp.ClientSession:
    global _http_session
    if _http_session is None or _http_session.closed:
        connector = aiohttp.TCPConnector(limit=5, ttl_dns_cache=300)
        _http_session = aiohttp.ClientSession(connector=connector)
    return _http_session


async def notify_express(payload: dict) -> None:
    """Forward event to Express. Best-effort: never raises."""
    express_url = os.environ.get("PYROGRAM_EXPRESS_URL", "http://localhost:5000")
    internal_key = os.environ.get("PYROGRAM_INTERNAL_KEY", "")
    if not internal_key:
        return
    try:
        session = await get_http()
        async with session.post(
            f"{express_url}/api/pyrogram/event",
            json=payload,
            headers={
                "X-Internal-Key": internal_key,
                "Content-Type": "application/json",
            },
            timeout=aiohttp.ClientTimeout(total=NOTIFY_TIMEOUT),
        ) as resp:
            if resp.status not in (200, 201):
                body = await resp.text()
                logger.debug(f"[Notify] Express returned {resp.status}: {body[:120]}")
    except aiohttp.ClientConnectorError:
        logger.debug("[Notify] Express unreachable — skipping")
    except asyncio.TimeoutError:
        logger.debug("[Notify] Express timeout — skipping")
    except Exception as e:
        logger.debug(f"[Notify] Error: {e}")


# ── Main listener ──────────────────────────────────────────────────────────────
async def run() -> None:
    api_id_str = os.environ.get("TELEGRAM_API_ID")
    api_hash = os.environ.get("TELEGRAM_API_HASH")
    session_string = os.environ.get("PYROGRAM_SESSION_STRING", "").strip()

    if not api_id_str:
        logger.error("TELEGRAM_API_ID env var is not set")
        sys.exit(1)
    if not api_hash:
        logger.error("TELEGRAM_API_HASH env var is not set")
        sys.exit(1)

    try:
        api_id = int(api_id_str)
    except ValueError:
        logger.error(f"TELEGRAM_API_ID must be a number, got: {api_id_str!r}")
        sys.exit(1)

    SESSION_DIR.mkdir(parents=True, exist_ok=True)
    session_path = str(SESSION_DIR / "vacabot_user")

    # Always try string session first, fall back to file session
    use_string_session = bool(session_string)
    if use_string_session:
        logger.info("[Pyrogram] Using PYROGRAM_SESSION_STRING")
    else:
        logger.info("[Pyrogram] No session string — will use file session")

    reconnect_delay = RECONNECT_INITIAL_DELAY

    while True:
        try:
            app = Client(
                name="vacabot_listener",
                api_id=api_id,
                api_hash=api_hash,
                session_string=session_string if use_string_session else None,
            ) if use_string_session else Client(
                name=session_path,
                api_id=api_id,
                api_hash=api_hash,
            )

            # ── Message handler ───────────────────────────────────────────────
            @app.on_message(filters.channel & ~filters.service)
            async def on_post(_client: Client, message: Message) -> None:
                try:
                    chat = message.chat
                    text = (message.text or message.caption or "").strip()
                    if len(text) < MIN_MESSAGE_LENGTH:
                        return

                    channel_name = chat.title or str(chat.id)
                    preview = text[:100].replace("\n", " ")
                    logger.info(f"[MSG] {channel_name}: {preview}…")

                    await notify_express({
                        "type": "message",
                        "data": {
                            "channelId": str(chat.id),
                            "channelName": channel_name,
                            "channelUsername": chat.username,
                            "messageId": message.id,
                            "text": text,
                        },
                    })
                except Exception as exc:
                    logger.error(f"[Handler] Error: {exc}")

            # ── Start client ──────────────────────────────────────────────────
            logger.info("[Pyrogram] Connecting...")
            try:
                await app.start()
            except Exception as e:
                logger.error(f"[Pyrogram] Failed to start: {e!r}")
                raise
            
            try:
                me = await app.get_me()
            except Exception as e:
                logger.error(f"[Pyrogram] Failed to get_me(): {e!r}")
                raise
                
            logger.info(
                f"[Pyrogram] ✅  Connected as: {me.first_name}"
                f" (@{me.username or 'no username'}, ID: {me.id})"
            )

            # Notify Express that we're connected
            await notify_express({
                "type": "status",
                "data": {"connected": True, "userId": me.id, "name": me.username},
            })

            # Reset backoff on successful connection
            reconnect_delay = RECONNECT_INITIAL_DELAY

            # Join all channels from channels.txt
            channels = read_channels()
            try:
                await join_all(app, channels)
            except Exception as e:
                logger.error(f"[Pyrogram] Failed to join channels: {e!r}")
                raise

            logger.info(
                f"[Pyrogram] 🎧  Listening for messages from {len(channels)} channel(s). "
                "Press Ctrl+C to stop."
            )

            # Wait until cancelled
            try:
                await idle()
            except Exception as e:
                logger.error(f"[Pyrogram] Error during idle: {e!r}")
                raise

        except (KeyboardInterrupt, asyncio.CancelledError, SystemExit):
            logger.info("[Pyrogram] Shutdown requested — exiting.")
            break

        except FloodWait as e:
            logger.warning(f"[Pyrogram] FloodWait {e.value}s — waiting...")
            await asyncio.sleep(e.value + 2)
            # Don't increase reconnect_delay for FloodWait

        except Exception as exc:
            import traceback
            logger.error(
                f"[Pyrogram] Unexpected error: {exc!r}"
            )
            logger.error(f"[Pyrogram] Traceback: {traceback.format_exc()}")
            logger.error(
                f"[Pyrogram] Reconnecting in {reconnect_delay}s..."
            )
            await asyncio.sleep(reconnect_delay)
            reconnect_delay = min(reconnect_delay * 2, RECONNECT_MAX_DELAY)

        finally:
            # Try to stop cleanly — ignore errors during teardown
            try:
                if app.is_connected:
                    await app.stop()
                    logger.info("[Pyrogram] Disconnected cleanly")
            except Exception:
                pass

    # Close shared HTTP session
    global _http_session
    if _http_session and not _http_session.closed:
        await _http_session.close()


# ── Entry point ────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)

    def _shutdown(sig_name: str) -> None:
        logger.info(f"[Pyrogram] Signal {sig_name} received — shutting down...")
        for task in asyncio.all_tasks(loop):
            task.cancel()

    for _sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(_sig, lambda s=_sig.name: _shutdown(s))
        except NotImplementedError:
            pass  # Windows doesn't support add_signal_handler

    try:
        loop.run_until_complete(run())
    except (KeyboardInterrupt, asyncio.CancelledError):
        pass
    finally:
        loop.close()
