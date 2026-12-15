import asyncio
from collections import Counter

from .browser import BrowserManager, PageResult
from .contacts import roles_match, separate_shared_contacts
from .config import MAX_PAGES_PER_DOMAIN, ENABLE_SERPAPI
from .discovery import discover_links, link_priority, same_site
from .extraction import clean_html
from .llm import extract_structured_data, set_extraction_status
from .logger import get_logger
from .network import domain_name
from .schemas import CompanyIntelligence, Leader, SerpSearchResult
from .search import search_leadership, search_person_linkedin
from .website import PERSON_NAME, add_person, person_key, site_facts

logger = get_logger(__name__)


def apply_profiles(intel: CompanyIntelligence, results: list[SerpSearchResult]) -> None:
    # Search results have already been checked for the target company and a current role.
    by_name = {}
    for result in results:
        if result.linkedin_url and PERSON_NAME.fullmatch(result.name):
            by_name.setdefault(person_key(result.name), {})[result.linkedin_url] = result
    existing = {person_key(person.name): person for person in intel.leadership}
    counts = Counter(person_key(person.name) for person in intel.leadership)
    for key, profiles in by_name.items():
        if len(profiles) != 1 or counts[key] > 1:
            continue
        result = next(iter(profiles.values()))
        person = existing.get(key)
        if person:
            if not person.linkedin_url and roles_match(person.role, result.role):
                person.linkedin_url = person.linkedin_source_url = result.linkedin_url
                person.linkedin_grounded = False
        elif not existing:
            intel.leadership.append(Leader(
                name=result.name, role=result.role, linkedin_url=result.linkedin_url,
                linkedin_source_url=result.linkedin_url, linkedin_grounded=False,
                source_url=result.linkedin_url, grounded=False,
            ))


async def find_missing_profiles(intel: CompanyIntelligence) -> None:
    limit = asyncio.Semaphore(3)

    async def lookup(name: str):
        async with limit:
            results = await search_person_linkedin(name, intel.company_name)
        apply_profiles(intel, [r for r in results if person_key(r.name) == person_key(name)])

    counts = Counter(person_key(person.name) for person in intel.leadership)
    names = [p.name for p in intel.leadership if p.grounded and not p.linkedin_url
             and counts[person_key(p.name)] == 1 and len(p.name) <= 90 and PERSON_NAME.fullmatch(p.name)]
    await asyncio.gather(*(lookup(name) for name in names[:10]))


def _read_page(page: PageResult, company_name: str):
    text = page.text if page.text is not None else clean_html(page.html)
    facts = site_facts(page.html, page.final_url, company_name)
    links, emails = discover_links(page.final_url, page.html)
    return text, facts, links, emails


async def process_domain(domain: str, browser_manager: BrowserManager) -> CompanyIntelligence:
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
        pages[url], facts[url], links, emails[url] = await asyncio.to_thread(
            _read_page, page, facts[home.final_url][0] if facts else ""
        )
        pending.update(link for link in links if link.rstrip("/") not in visited
                       and same_site(home.final_url, link) and link_priority(link)[0] < 4)

    logger.info("Collected %s pages for %s", len(pages), domain)
    intel = await extract_structured_data(domain, pages, emails)
    people = {}
    offerings = {}
    for url, (name, summary, members, products) in facts.items():
        for product in products:
            offerings.setdefault(product.name.casefold(), product)
        if intel.company_name == domain and name:
            intel.company_name = name
        if not intel.company_overview and summary and (url == home.final_url or link_priority(url)[0] == 1):
            intel.company_overview, intel.overview_source_url = summary, url
        for member in members:
            add_person(people, member)

    for product in intel.products_services:
        offerings.setdefault(product.name.casefold(), product)
    intel.products_services = list(offerings.values())[:8]

    for leader in intel.leadership:
        add_person(people, leader)
    intel.leadership = [person for group in people.values() for person in group]
    separate_shared_contacts(intel)

    missing_profiles = not intel.leadership or any(not p.linkedin_url for p in intel.leadership)
    if ENABLE_SERPAPI and missing_profiles and intel.company_name != domain:
        try:
            if intel.leadership:
                await asyncio.wait_for(find_missing_profiles(intel), timeout=10)
            else:
                results = await asyncio.wait_for(search_leadership(intel.company_name), timeout=5)
                apply_profiles(intel, results)
        except asyncio.TimeoutError:
            logger.info("Profile search deadline reached")
        separate_shared_contacts(intel)

    if intel.company_overview or intel.leadership or intel.products_services:
        set_extraction_status(intel)
    return intel
