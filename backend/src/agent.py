import asyncio

from .browser import BrowserManager
from .config import MAX_PAGES_PER_DOMAIN, ENABLE_SERPAPI
from .discovery import discover_links, link_priority, same_site
from .extraction import clean_html
from .llm import extract_structured_data, set_extraction_status
from .logger import get_logger
from .network import domain_name
from .schemas import CompanyIntelligence, Leader
from .search import search_leadership
from .website import person_key, site_facts

logger = get_logger(__name__)


async def process_domain(domain: str, browser_manager: BrowserManager, *, website_only: bool = False) -> CompanyIntelligence:
    domain = domain_name(domain)
    home = await browser_manager.get_page_content(f"https://{domain}")
    if not home.html or home.blocked:
        reason = "Homepage blocked the request" if home.blocked else "Homepage unreachable"
        return CompanyIntelligence(domain=domain, company_name=domain, extraction_status=f"Failed - {reason}")

    pages, emails, facts = {}, {}, {}
    pending, visited = set(), set()
    page = home
    deadline = asyncio.get_running_loop().time() + 12
    for attempt in range(MAX_PAGES_PER_DOMAIN):
        if attempt:
            if not pending or asyncio.get_running_loop().time() >= deadline:
                break
            link = min(pending, key=link_priority)
            pending.remove(link)
            visited.add(link.rstrip("/"))
            try:
                page = await asyncio.wait_for(
                    browser_manager.get_page_content(link), min(6, deadline - asyncio.get_running_loop().time())
                )
            except asyncio.TimeoutError:
                continue
        url = page.final_url
        if not page.html or page.blocked or url in pages or not same_site(home.final_url, url):
            continue
        visited.add(url.rstrip("/"))
        pages[url] = clean_html(page.html)
        facts[url] = site_facts(page.html, url)
        links, emails[url] = discover_links(url, page.html)
        pending.update(link for link in links if link.rstrip("/") not in visited
                       and same_site(home.final_url, link) and link_priority(link)[0] < 4)

    logger.info("Collected %s pages for %s", len(pages), domain)
    intel = await extract_structured_data(domain, pages, emails, website_only=website_only)
    people = {}
    for url, (name, summary, members) in facts.items():
        if intel.company_name == domain and name:
            intel.company_name = name
        if not intel.company_overview and summary and (url == home.final_url or link_priority(url)[0] == 1):
            intel.company_overview, intel.overview_source_url = summary, url
        for member in members:
            previous = people.setdefault(person_key(member.name), member)
            if not previous.linkedin_url and member.linkedin_url:
                people[person_key(member.name)] = member

    for leader in intel.leadership:
        people.setdefault(person_key(leader.name), leader)
    intel.leadership = list(people.values())

    # Only send the company name to optional search, never a list of people.
    if not website_only and ENABLE_SERPAPI and not intel.leadership and intel.company_name != domain:
        try:
            results = await asyncio.wait_for(search_leadership(intel.company_name), timeout=5)
        except asyncio.TimeoutError:
            results = []
        for result in results:
            if result.linkedin_url:
                intel.leadership.append(Leader(
                    name=result.name, role=result.role, linkedin_url=result.linkedin_url,
                    source_url=result.linkedin_url, grounded=False,
                ))

    if intel.company_overview or intel.leadership:
        set_extraction_status(intel)
    return intel
