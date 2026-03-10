import asyncio
import logging
import os
import aiohttp
from pyrogram import Client, filters
from pyrogram.types import Message
from pyrogram.errors import (
    ApiIdInvalid, AuthKeyUnregistered, UserDeactivated,
    FloodWait, ChannelPrivate, ChatAdminRequired
)

logger = logging.getLogger(__name__)

SESSION_DIR = os.path.join(os.path.dirname(__file__), "session")


class VacaBotClient:
    def __init__(self, api_id: int, api_hash: str, bot_token: str, internal_key: str, express_url: str):
        self.api_id = api_id
        self.api_hash = api_hash
        self.bot_token = bot_token
        self.internal_key = internal_key
        self.express_url = express_url.rstrip("/")
        self._app: Client | None = None
        self._http: aiohttp.ClientSession | None = None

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
