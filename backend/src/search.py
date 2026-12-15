import asyncio
import re
from urllib.parse import urlsplit

import aiohttp

from .config import SERPAPI_API_KEY
from .logger import get_logger
from .schemas import SerpSearchResult

logger = get_logger(__name__)

LEADERSHIP_TITLE = re.compile(
    r"\b(?:chief\b.+\bofficer|ceo|cfo|coo|cto|cmo|cio|co[- ]?founder|founder|president|director|vice president|vp|counsel|chair|head of|manager|lead|engineer|recruiter)\b",
    re.IGNORECASE,
)


def linkedin_profile_url(url: str) -> str | None:
    try:
        profile = urlsplit(url)
        if (
            profile.scheme == "https" and profile.hostname
            and (profile.hostname == "linkedin.com" or profile.hostname.endswith(".linkedin.com"))
            and profile.netloc.lower() == profile.hostname
            and re.fullmatch(r"/in/[\w%.-]+/?", profile.path)
        ):
            return f"https://{profile.hostname}{profile.path.rstrip('/')}"
    except ValueError:
        pass
    return None


def _parse_profile(title: str, url: str, company_name: str, *, known_person: bool = False, snippet: str = "") -> SerpSearchResult | None:
    profile_url = linkedin_profile_url(url)
    headline = re.split(r"\s+\|\s+LinkedIn\s*$", title, flags=re.IGNORECASE)[0]
    parts = re.split(r"\s+[-–—]\s+", headline, maxsplit=2)
    if not profile_url or len(parts) < 2:
        return None
    name, role = parts[:2]
    if len(parts) == 3:
        company = parts[2]
    else:
        role, separator, company = role.rpartition(" at ")
        if not separator:
            # Accept only an explicit "Name. Role. Company" header in the excerpt.
            role = parts[1].strip()
            intro = re.escape(f"{name}. {role}. {company_name}") + r"(?=$|\s*[.,·|])"
            if not known_person or not isinstance(snippet, str) or not re.match(intro, snippet.strip(), re.I):
                return None
            company = company_name
    name, role = name.strip(), role.strip()
    if (
        not name or " ".join(company.split()).casefold() != " ".join(company_name.split()).casefold()
        or not role or (not known_person and not LEADERSHIP_TITLE.search(role))
        or re.search(r"\b(?:former|retired|previously|ex[- ])\b", role, re.IGNORECASE)
    ):
        return None
    return SerpSearchResult(name=name, role=role, linkedin_url=profile_url)


async def _search_profiles(query: str, company_name: str, *, known_person: bool = False) -> list[SerpSearchResult]:
    if not SERPAPI_API_KEY or not company_name or company_name.lower() in ("unknown", "none", "n/a"):
        return []

    params = {"engine": "google", "q": query, "api_key": SERPAPI_API_KEY, "num": 10}
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=8)) as session:
            for attempt in range(2):
                async with session.get("https://serpapi.com/search", params=params, allow_redirects=False) as response:
                    if response.status == 429 and attempt == 0:
                        retry_after = response.headers.get("Retry-After", "")
                        delay = min(int(retry_after), 5) if retry_after.isdecimal() and len(retry_after) <= 3 else 2
                        await asyncio.sleep(delay)
                        continue
                    if response.status != 200:
                        logger.warning("Leadership search returned HTTP %s", response.status)
                        return []
                    data = await response.json()
                    rows = data.get("organic_results") if isinstance(data, dict) else None
                    if not isinstance(rows, list):
                        return []
                    results = {}
                    for row in rows:
                        if not isinstance(row, dict):
                            continue
                        title, link = row.get("title"), row.get("link")
                        if not isinstance(title, str) or not isinstance(link, str):
                            continue
                        result = _parse_profile(title, link, company_name, known_person=known_person,
                                                snippet=row.get("snippet", ""))
                        if result:
                            results.setdefault((result.name.casefold(), result.linkedin_url), result)
                    return list(results.values())
    except (aiohttp.ClientError, asyncio.TimeoutError, ValueError) as error:
        logger.warning("Leadership search failed (%s)", type(error).__name__)
    return []


async def search_leadership(company_name: str) -> list[SerpSearchResult]:
    query = f'site:linkedin.com/in/ "{company_name}" (CEO OR Founder OR Director)'
    return await _search_profiles(query, company_name)


async def search_person_linkedin(name: str, company_name: str) -> list[SerpSearchResult]:
    query = f'site:linkedin.com/in/ "{name}" "{company_name}"'
    return await _search_profiles(query, company_name, known_person=True)
