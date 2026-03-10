import asyncio
import logging
import os
import sys
import signal
from client import VacaBotClient

logging.basicConfig(
    level=logging.INFO,
    format="[%(asctime)s] [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger(__name__)


async def main():
    api_id = os.environ.get("TELEGRAM_API_ID")
    api_hash = os.environ.get("TELEGRAM_API_HASH")
    bot_token = os.environ.get("TELEGRAM_BOT_TOKEN")
    internal_key = os.environ.get("PYROGRAM_INTERNAL_KEY")
    express_url = os.environ.get("PYROGRAM_EXPRESS_URL", "http://localhost:5000")

    missing = []
    if not api_id:
        missing.append("TELEGRAM_API_ID")
    if not api_hash:
        missing.append("TELEGRAM_API_HASH")
    if not bot_token:
        missing.append("TELEGRAM_BOT_TOKEN")
    if not internal_key:
        missing.append("PYROGRAM_INTERNAL_KEY")

    if missing:
        logger.error(f"Missing required env vars: {', '.join(missing)}")
        sys.exit(1)

    client = VacaBotClient(
        api_id=int(api_id),
        api_hash=api_hash,
        bot_token=bot_token,
        internal_key=internal_key,
        express_url=express_url,
    )

    loop = asyncio.get_running_loop()

    def _shutdown():
        logger.info("[Pyrogram] Shutting down...")
        for task in asyncio.all_tasks(loop):
            task.cancel()

    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, _shutdown)

    await client.run()


if __name__ == "__main__":
    asyncio.run(main())
