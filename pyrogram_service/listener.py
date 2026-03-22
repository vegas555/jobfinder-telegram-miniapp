"""
VacaBot — Pyrogram User Listener (Polling mode)
Слушает каналы из channels.txt, периодически проверяет новые сообщения,
пересылает новые посты в Express-сервер.
Запуск: python3 pyrogram_service/listener.py
"""

import asyncio
import logging
import os
import sys
import signal
import json
from pathlib import Path

try:
    import aiohttp
    from pyrogram import Client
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
        AuthKeyDuplicated,
    )
except ImportError as e:
    print(f"[ERROR] Missing package: {e}")
    print("Run: pip install pyrogram tgcrypto aiohttp")
    sys.exit(1)

logging.basicConfig(
    level=logging.INFO,
    format="[%(asctime)s] [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
    handlers=[logging.StreamHandler(sys.stdout)],
)
logger = logging.getLogger("vacabot.listener")

BASE_DIR = Path(__file__).parent.parent
CHANNELS_FILE = BASE_DIR / "channels.txt"
STATE_FILE = Path(__file__).parent / "poll_state.json"

POLL_INTERVAL = 30
JOIN_DELAY_BETWEEN = 1.5
MIN_MESSAGE_LENGTH = 30
NOTIFY_TIMEOUT = 10
MESSAGES_PER_POLL = 5


def read_channels() -> list[str]:
    if not CHANNELS_FILE.exists():
        logger.warning(f"channels.txt not found at {CHANNELS_FILE}")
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


def load_poll_state() -> dict[str, int]:
    if STATE_FILE.exists():
        try:
            return json.loads(STATE_FILE.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {}


def save_poll_state(state: dict[str, int]):
    try:
        STATE_FILE.write_text(json.dumps(state), encoding="utf-8")
    except Exception as e:
        logger.warning(f"[State] Cannot save: {e}")


async def try_join(client: Client, channel: str) -> bool:
    try:
        await client.join_chat(channel)
        logger.info(f"[Join] ✅ Joined: {channel}")
        return True
    except UserAlreadyParticipant:
        logger.info(f"[Join] Already member: {channel}")
        return True
    except FloodWait as e:
        logger.warning(f"[Join] FloodWait {e.value}s for {channel}")
        await asyncio.sleep(e.value + 1)
        return await try_join(client, channel)
    except ChannelPrivate:
        logger.warning(f"[Join] ❌ Private: {channel}")
        return False
    except InviteHashExpired:
        logger.warning(f"[Join] ❌ Invite expired: {channel}")
        return False
    except (PeerIdInvalid, UsernameNotOccupied, UsernameInvalid):
        logger.warning(f"[Join] ❌ Not found: {channel}")
        return False
    except ChatAdminRequired:
        logger.warning(f"[Join] ❌ Admin required: {channel}")
        return False
    except Exception as e:
        logger.warning(f"[Join] ❌ Error for {channel}: {e}")
        return False


_http_session: aiohttp.ClientSession | None = None


async def get_http() -> aiohttp.ClientSession:
    global _http_session
    if _http_session is None or _http_session.closed:
        connector = aiohttp.TCPConnector(limit=5, ttl_dns_cache=300)
        _http_session = aiohttp.ClientSession(connector=connector)
    return _http_session


async def notify_express(payload: dict) -> bool:
    express_url = os.environ.get("PYROGRAM_EXPRESS_URL", "http://localhost:5000")
    internal_key = os.environ.get("PYROGRAM_INTERNAL_KEY", "")
    if not internal_key:
        logger.warning("[Notify] PYROGRAM_INTERNAL_KEY not set — skipping")
        return False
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
            if resp.status in (200, 201):
                return True
            else:
                body = await resp.text()
                logger.warning(f"[Notify] Express {resp.status}: {body[:200]}")
                return False
    except aiohttp.ClientConnectorError:
        logger.warning("[Notify] Express unreachable")
        return False
    except asyncio.TimeoutError:
        logger.warning("[Notify] Express timeout")
        return False
    except Exception as e:
        logger.warning(f"[Notify] Error: {e}")
        return False


async def poll_channel(app: Client, chat_id: int, chat_title: str, chat_username: str | None, last_msg_id: int) -> int:
    """Poll a single channel for new messages. Returns the new last_msg_id."""
    new_last = last_msg_id
    new_messages: list[Message] = []

    try:
        async for msg in app.get_chat_history(chat_id, limit=MESSAGES_PER_POLL):
            if msg.id <= last_msg_id:
                break
            new_messages.append(msg)
            if msg.id > new_last:
                new_last = msg.id
    except FloodWait as e:
        logger.warning(f"[Poll] FloodWait {e.value}s for {chat_title}")
        await asyncio.sleep(e.value + 1)
        return last_msg_id
    except Exception as e:
        logger.warning(f"[Poll] Error reading {chat_title}: {e}")
        return last_msg_id

    new_messages.reverse()

    for msg in new_messages:
        text = (msg.text or msg.caption or "").strip()
        if len(text) < MIN_MESSAGE_LENGTH:
            continue

        preview = text[:100].replace("\n", " ")
        logger.info(f"[NEW] {chat_title}: {preview}…")

        # Get message author: from_user.username or author_signature (for anonymous admins)
        message_author = None
        if msg.from_user and msg.from_user.username:
            message_author = msg.from_user.username
        elif msg.author_signature:
            message_author = msg.author_signature

        await notify_express({
            "type": "message",
            "data": {
                "channelId": str(chat_id),
                "channelName": chat_title,
                "channelUsername": chat_username,
                "messageId": msg.id,
                "text": text,
                "messageAuthor": message_author,
            },
        })

    return new_last


async def run() -> None:
    # If spawned by Node/Express server, skip — Express should not run listener.
    # The listener runs ONLY as the Channel Listener workflow to avoid AUTH_KEY_DUPLICATED
    # during production deployments where multiple Express instances start simultaneously.
    if os.environ.get("LISTENER_SOURCE") == "node":
        logger.info("[Pyrogram] Spawned by Express — skipping. Use the Channel Listener workflow instead.")
        return

    logger.info("[Pyrogram] Starting as Channel Listener workflow → will forward events to server")

    api_id_str = os.environ.get("TELEGRAM_API_ID")
    api_hash = os.environ.get("TELEGRAM_API_HASH")
    session_string = os.environ.get("PYROGRAM_SESSION_STRING", "").strip()

    if not api_id_str:
        logger.error("TELEGRAM_API_ID not set")
        sys.exit(1)
    if not api_hash:
        logger.error("TELEGRAM_API_HASH not set")
        sys.exit(1)

    try:
        api_id = int(api_id_str)
    except ValueError:
        logger.error(f"TELEGRAM_API_ID must be a number, got: {api_id_str!r}")
        sys.exit(1)

    # Running as workflow — always use persistent retry mode (many retries, long wait)
    # so the listener survives until production is redeployed without the competing listener.
    is_production = True
    use_string_session = bool(session_string)
    if use_string_session:
        logger.info("[Pyrogram] Using PYROGRAM_SESSION_STRING")
    else:
        logger.info("[Pyrogram] No session string — will use file session")

    def create_client() -> Client:
        if use_string_session:
            return Client(
                name="vacabot_listener",
                api_id=api_id,
                api_hash=api_hash,
                session_string=session_string,
            )
        return Client(
            name=str(Path(__file__).parent / "session" / "vacabot_user"),
            api_id=api_id,
            api_hash=api_hash,
        )

    app: Client | None = None
    max_auth_retries = 10 if is_production else 3
    for attempt in range(1, max_auth_retries + 1):
        try:
            app = create_client()
            logger.info(f"[Pyrogram] Connecting (attempt {attempt}/{max_auth_retries})...")
            await app.start()
            break
        except AuthKeyDuplicated:
            if app:
                try:
                    await app.stop()
                except Exception:
                    pass
                app = None
            wait = 60 if is_production else 30
            logger.warning(f"[Pyrogram] AUTH_KEY_DUPLICATED — another instance is using this session. Retrying in {wait}s (attempt {attempt}/{max_auth_retries})")
            if attempt == max_auth_retries:
                if not is_production:
                    logger.info("[Pyrogram] Dev mode: giving up — production listener is handling it")
                    return
                logger.error("[Pyrogram] Max retries reached, exiting")
                sys.exit(1)
            await asyncio.sleep(wait)
        except Exception as e:
            logger.error(f"[Pyrogram] Connection error: {type(e).__name__}: {e}")
            if app:
                try:
                    await app.stop()
                except Exception:
                    pass
                app = None
            if attempt == max_auth_retries:
                sys.exit(1)
            await asyncio.sleep(15)

    if not app:
        logger.error("[Pyrogram] Failed to connect")
        return

    me = await app.get_me()
    logger.info(f"[Pyrogram] ✅ Connected as: {me.first_name} (@{me.username or 'no username'}, ID: {me.id})")

    await notify_express({
        "type": "status",
        "data": {"connected": True, "userId": me.id, "name": me.username},
    })

    channels = read_channels()
    resolved: list[dict] = []

    for idx, ch in enumerate(channels):
        ok = await try_join(app, ch)
        if ok:
            try:
                chat = await app.get_chat(ch)
                resolved.append({
                    "id": chat.id,
                    "title": chat.title or str(chat.id),
                    "username": chat.username,
                })
                logger.info(f"[Peer] Cached: {chat.title} (ID: {chat.id})")
            except Exception as e:
                logger.warning(f"[Peer] Cannot resolve {ch}: {e}")
        if idx < len(channels) - 1:
            await asyncio.sleep(JOIN_DELAY_BETWEEN)

    logger.info(f"[Join] Result: {len(resolved)}/{len(channels)} channels accessible")

    if not resolved:
        logger.error("[Pyrogram] No channels accessible — exiting")
        await app.stop()
        return

    poll_state = load_poll_state()

    for ch in resolved:
        cid_str = str(ch["id"])
        if cid_str not in poll_state:
            try:
                async for msg in app.get_chat_history(ch["id"], limit=1):
                    poll_state[cid_str] = msg.id
                    logger.info(f"[Init] {ch['title']}: last_msg_id = {msg.id}")
            except Exception as e:
                poll_state[cid_str] = 0
                logger.warning(f"[Init] Cannot read {ch['title']}: {e}")

    save_poll_state(poll_state)

    logger.info(f"[Pyrogram] 🔄 Polling {len(resolved)} channel(s) every {POLL_INTERVAL}s. Press Ctrl+C to stop.")

    shutdown = asyncio.Event()

    def handle_signal():
        logger.info("[Pyrogram] Shutdown requested")
        shutdown.set()

    loop = asyncio.get_event_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, handle_signal)
        except NotImplementedError:
            pass

    poll_count = 0
    while not shutdown.is_set():
        try:
            await asyncio.wait_for(shutdown.wait(), timeout=POLL_INTERVAL)
            break
        except asyncio.TimeoutError:
            pass

        poll_count += 1
        total_new = 0
        try:
            for ch in resolved:
                cid_str = str(ch["id"])
                last_id = poll_state.get(cid_str, 0)
                new_last = await poll_channel(app, ch["id"], ch["title"], ch.get("username"), last_id)
                if new_last > last_id:
                    total_new += (new_last - last_id)
                    poll_state[cid_str] = new_last

            if total_new > 0:
                save_poll_state(poll_state)
                logger.info(f"[Poll #{poll_count}] Found ~{total_new} new message(s)")
            else:
                if poll_count % 10 == 0:
                    logger.info(f"[Poll #{poll_count}] No new messages (heartbeat)")
        except FloodWait as e:
            logger.warning(f"[Poll] FloodWait {e.value}s — pausing polls")
            await asyncio.sleep(e.value + 1)
        except Exception as e:
            logger.error(f"[Poll] Fatal error in poll cycle: {type(e).__name__}: {e}")
            logger.info("[Poll] Attempting reconnection in 10s...")
            await asyncio.sleep(10)
            try:
                logger.info("[Poll] Reconnecting to Telegram...")
                await app.stop()
                await asyncio.sleep(2)
                await app.start()
                logger.info("[Poll] ✅ Reconnected successfully")
            except Exception as reconnect_err:
                logger.error(f"[Poll] Reconnection failed: {reconnect_err} — will retry next cycle")

    logger.info("[Pyrogram] Shutting down...")
    try:
        await app.stop()
        logger.info("[Pyrogram] Disconnected cleanly")
    except Exception:
        pass

    global _http_session
    if _http_session and not _http_session.closed:
        await _http_session.close()


if __name__ == "__main__":
    asyncio.run(run())
