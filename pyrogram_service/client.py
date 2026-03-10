import asyncio
import logging
import os
import aiohttp
from aiohttp import web
from pyrogram import Client, filters
from pyrogram.types import Message
from pyrogram.errors import (
    ApiIdInvalid, AuthKeyUnregistered, UserDeactivated,
    FloodWait, ChannelPrivate, ChatAdminRequired, UserAlreadyParticipant,
    InviteHashExpired, PeerIdInvalid
)

logger = logging.getLogger(__name__)

SESSION_DIR = os.path.join(os.path.dirname(__file__), "session")
LOCAL_PORT = int(os.environ.get("PYROGRAM_LOCAL_PORT", "5001"))


class VacaBotClient:
    def __init__(self, api_id: int, api_hash: str, bot_token: str, internal_key: str, express_url: str):
        self.api_id = api_id
        self.api_hash = api_hash
        self.bot_token = bot_token
        self.internal_key = internal_key
        self.express_url = express_url.rstrip("/")
        self._app: Client | None = None
        self._http: aiohttp.ClientSession | None = None
        self._web_runner: web.AppRunner | None = None

    async def run(self):
        os.makedirs(SESSION_DIR, exist_ok=True)
        session_name = os.path.join(SESSION_DIR, "vacabot_bot")

        self._app = Client(
            name=session_name,
            api_id=self.api_id,
            api_hash=self.api_hash,
            bot_token=self.bot_token,
        )

        self._app.add_handler(
            __import__("pyrogram.handlers", fromlist=["MessageHandler"]).MessageHandler(
                self._on_channel_post,
                filters.channel
            )
        )

        connector = aiohttp.TCPConnector(limit=10)
        self._http = aiohttp.ClientSession(connector=connector)

        try:
            logger.info("[Pyrogram] Connecting as bot via MTProto...")
            await self._app.start()
            me = await self._app.get_me()
            logger.info(f"[Pyrogram] Connected: @{me.username} (ID: {me.id})")
            await self._notify_express("status", {"connected": True, "userId": me.id, "name": me.username})

            await self._start_http_server()
            asyncio.create_task(self._auto_join_loop())

            await asyncio.Event().wait()

        except ApiIdInvalid:
            logger.error("[Pyrogram] Invalid API_ID or API_HASH")
        except AuthKeyUnregistered:
            logger.error("[Pyrogram] Auth key unregistered — deleting session and restarting")
            self._delete_session(session_name)
        except UserDeactivated:
            logger.error("[Pyrogram] Account deactivated")
        except FloodWait as e:
            logger.warning(f"[Pyrogram] FloodWait {e.value}s")
            await asyncio.sleep(e.value)
        except (KeyboardInterrupt, asyncio.CancelledError):
            pass
        except Exception as e:
            logger.error(f"[Pyrogram] Error: {e}")
        finally:
            await self.stop()

    async def stop(self):
        if self._web_runner:
            try:
                await self._web_runner.cleanup()
            except Exception:
                pass
        if self._app and self._app.is_connected:
            try:
                await self._app.stop()
                logger.info("[Pyrogram] Disconnected")
            except Exception:
                pass
        if self._http and not self._http.closed:
            await self._http.close()

    def _delete_session(self, session_name: str):
        for ext in [".session", ".session-journal"]:
            path = session_name + ext
            if os.path.exists(path):
                os.remove(path)
                logger.info(f"[Pyrogram] Deleted {path}")

    async def _fetch_channels(self) -> list[dict]:
        if not self._http:
            return []
        url = f"{self.express_url}/api/pyrogram-channels"
        headers = {"X-Internal-Key": self.internal_key}
        try:
            async with self._http.get(url, headers=headers, timeout=aiohttp.ClientTimeout(total=10)) as resp:
                text = await resp.text()
                if resp.status == 200:
                    import json
                    data = json.loads(text)
                    return data.get("channels", [])
                else:
                    logger.warning(f"[Pyrogram] Channels endpoint returned {resp.status}: {text[:200]}")
        except Exception as e:
            logger.warning(f"[Pyrogram] Failed to fetch channels: {e}")
        return []

    async def list_channels_status(self) -> dict:
        """Check which tracked channels the bot is actually a member of."""
        if not self._app or not self._app.is_connected:
            return {"channels": [], "note": "Not connected"}

        channels = await self._fetch_channels()
        result = []
        for ch in channels:
            username = ch.get("username")
            name = ch.get("name", ch.get("id", "?"))
            try:
                chat = await self._app.get_chat(ch["id"])
                result.append({"username": username, "name": name, "accessible": True})
            except Exception:
                result.append({"username": username, "name": name, "accessible": False})
        return {
            "channels": result,
            "note": "Bots cannot join channels themselves — must be added manually by channel admins"
        }

    async def join_all_channels(self) -> dict:
        """Bots cannot join channels via API. Return clear status instead."""
        channels = await self._fetch_channels()
        logger.info(
            f"[JoinChannels] Tracking {len(channels)} channel(s). "
            "Note: Bot accounts cannot join channels programmatically. "
            "Please add @VacaBota_bot to each channel manually as admin/member."
        )
        return {
            "joined": 0,
            "errors": 0,
            "tracked": len(channels),
            "note": "Bot must be added to channels manually by channel admins"
        }

    async def _auto_join_loop(self):
        await asyncio.sleep(5)
        channels = await self._fetch_channels()
        if channels:
            logger.info(
                f"[Pyrogram] Listening for posts from {len(channels)} channel(s). "
                "Make sure @VacaBota_bot is added as a member/admin to each channel."
            )

    async def _start_http_server(self):
        internal_key = self.internal_key

        async def handle_join(request: web.Request) -> web.Response:
            key = request.headers.get("X-Internal-Key", "")
            if key != internal_key:
                return web.json_response({"error": "Unauthorized"}, status=401)
            result = await self.join_all_channels()
            return web.json_response({"ok": True, **result})

        async def handle_health(request: web.Request) -> web.Response:
            return web.json_response({"ok": True, "connected": bool(self._app and self._app.is_connected)})

        app_web = web.Application()
        app_web.router.add_post("/join", handle_join)
        app_web.router.add_get("/health", handle_health)

        self._web_runner = web.AppRunner(app_web)
        await self._web_runner.setup()
        site = web.TCPSite(self._web_runner, "127.0.0.1", LOCAL_PORT)
        await site.start()
        logger.info(f"[Pyrogram] HTTP server listening on port {LOCAL_PORT}")

    async def _on_channel_post(self, client: Client, message: Message):
        try:
            chat = message.chat
            channel_id = str(chat.id)
            channel_name = chat.title or channel_id
            channel_username = chat.username or None
            text = message.text or message.caption or ""

            if not text or len(text.strip()) < 30:
                return

            logger.info(f"[Pyrogram] Post from {channel_name} ({channel_id}), {len(text)} chars")

            await self._notify_express("message", {
                "channelId": channel_id,
                "channelName": channel_name,
                "channelUsername": channel_username,
                "messageId": message.id,
                "text": text,
            })

        except Exception as e:
            logger.error(f"[Pyrogram] Handler error: {e}")

    async def _notify_express(self, event_type: str, data: dict):
        if not self._http:
            return
        url = f"{self.express_url}/api/pyrogram/event"
        headers = {"X-Internal-Key": self.internal_key, "Content-Type": "application/json"}
        try:
            async with self._http.post(
                url,
                json={"type": event_type, "data": data},
                headers=headers,
                timeout=aiohttp.ClientTimeout(total=10)
            ) as resp:
                if resp.status not in (200, 201):
                    body = await resp.text()
                    logger.warning(f"[Pyrogram] Express {resp.status}: {body[:200]}")
        except aiohttp.ClientConnectorError:
            logger.warning("[Pyrogram] Cannot reach Express server")
        except Exception as e:
            logger.error(f"[Pyrogram] Notify error: {e}")
