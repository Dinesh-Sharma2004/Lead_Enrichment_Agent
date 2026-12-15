import asyncio
import aiohttp
from dataclasses import dataclass
from urllib.parse import urljoin, urlsplit
from .network import PublicResolver, public_url, source_url
from .logger import get_logger
from .extraction import inspect_page
from .config import PAGE_HYDRATION_TIMEOUT_MS

logger = get_logger(__name__)

try:
    from playwright.async_api import async_playwright, BrowserContext
    PLAYWRIGHT_AVAILABLE = True
except Exception:
    PLAYWRIGHT_AVAILABLE = False

@dataclass
class PageResult:
    final_url: str
    html: str
    blocked: bool = False
    status: int = 200
    text: str | None = None

class BrowserManager:
    def __init__(self, max_concurrent: int = 3, timeout_seconds: int = 30):
        self.max_concurrent = max_concurrent
        self.timeout = timeout_seconds * 1000
        self.timeout_sec = timeout_seconds
        self.playwright = None
        self.browser = None
        self.semaphore = asyncio.Semaphore(max_concurrent)
        self.use_fallback = not PLAYWRIGHT_AVAILABLE

    async def start(self) -> None:
        if not PLAYWRIGHT_AVAILABLE:
            logger.info("Playwright not installed in environment. Using HTTP scraper fallback.")
            self.use_fallback = True
            return

        try:
            self.playwright = await async_playwright().start()
            self.browser = await self.playwright.chromium.launch(headless=True)
            logger.info("Playwright browser started.")
        except Exception as e:
            logger.warning("Using HTTP scraping (%s)", type(e).__name__)
            self.use_fallback = True

    async def stop(self) -> None:
        if self.browser:
            try:
                await self.browser.close()
            except Exception:
                pass
        if self.playwright:
            try:
                await self.playwright.stop()
            except Exception:
                pass
        logger.info("Browser manager stopped.")

    async def _fetch(self, session, url, limit, *, script=False, origin=None):
        for _ in range(6):
            if origin and urlsplit(url)[:2] != origin:
                raise ValueError("Unexpected asset origin")
            async with session.get(public_url(url), allow_redirects=False) as response:
                if response.status in (301, 302, 303, 307, 308):
                    location = response.headers.get("Location")
                    if not location:
                        raise ValueError("Redirect without a destination")
                    target = urljoin(str(response.url), location)
                    if response.url.scheme == "https" and urlsplit(target).scheme != "https":
                        raise ValueError("Insecure redirect")
                    url = target
                    continue
                if response.status >= 400:
                    return PageResult(source_url(url), "", status=response.status)
                if not script and response.content_type not in ("text/html", "application/xhtml+xml", "text/plain"):
                    raise ValueError("Unsupported document type")
                body = bytearray()
                async for block in response.content.iter_chunked(65536):
                    if len(body) + len(block) > limit:
                        raise ValueError("Document size limit exceeded")
                    body.extend(block)
                encoding = response.charset or "utf-8"
                return PageResult(source_url(str(response.url)), body.decode(encoding, errors="replace"),
                                  status=response.status)
        raise ValueError("Too many redirects")

    async def _render_shell(self, session, result):
        # Keep the browser offline. Only the validated HTTP client can retrieve scripts.
        context: BrowserContext = await self.browser.new_context(service_workers="block", offline=True)
        remaining_scripts = 24

        async def intercept(route):
            nonlocal remaining_scripts
            request = route.request
            if request.url == result.final_url and request.resource_type == "document":
                return await route.fulfill(content_type="text/html", body=result.html)
            if (remaining_scripts and request.resource_type in ("script", "fetch", "xhr")
                    and request.method == "GET" and urlsplit(request.url).hostname == urlsplit(result.final_url).hostname):
                remaining_scripts -= 1
                try:
                    asset = await self._fetch(session, request.url, 2_000_000, script=True,
                                              origin=urlsplit(result.final_url)[:2])
                    mime = "text/javascript" if request.resource_type == "script" else "application/json"
                    return await route.fulfill(content_type=mime, body=asset.html, status=asset.status)
                except (aiohttp.ClientError, OSError, ValueError, LookupError):
                    pass
            await route.abort()

        try:
            await context.route("**/*", intercept)
            page = await context.new_page()
            await page.goto(result.final_url, wait_until="domcontentloaded", timeout=self.timeout)
            await page.wait_for_timeout(PAGE_HYDRATION_TIMEOUT_MS)
            rendered = await page.content()
            if len(rendered) <= 4_000_000:
                text, blocked = await asyncio.to_thread(inspect_page, rendered)
                if len(text) > len(result.text or ""):
                    result.html, result.text, result.blocked = rendered, text, blocked
        finally:
            await context.close()

    async def _load(self, url):
        connector = aiohttp.TCPConnector(resolver=PublicResolver(), limit=6)
        headers = {"User-Agent": "Mozilla/5.0 (compatible; LeadEnrichment/1.0)", "Accept": "text/html,*/*;q=0.8"}
        async with aiohttp.ClientSession(connector=connector, headers=headers, cookie_jar=aiohttp.DummyCookieJar()) as session:
            result = await self._fetch(session, url, 4_000_000)
            if not result.html:
                return result
            result.text, result.blocked = await asyncio.to_thread(inspect_page, result.html)
            if self.browser and not result.blocked and len(result.text) < 250:
                try:
                    await self._render_shell(session, result)
                except Exception as error:
                    logger.warning("Using original page HTML (%s)", type(error).__name__)
            return result

    async def get_page_content(self, url: str) -> PageResult:
        async with self.semaphore:
            try:
                return await asyncio.wait_for(self._load(url), timeout=self.timeout_sec)
            except (aiohttp.ClientError, OSError, ValueError, LookupError, asyncio.TimeoutError) as error:
                logger.warning("Website request failed (%s)", type(error).__name__)
                return PageResult("", "", status=500)
