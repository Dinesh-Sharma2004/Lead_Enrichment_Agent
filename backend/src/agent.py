import asyncio
from typing import Dict, List, Set
from collections import deque
from .browser import BrowserManager, PageResult
from .discovery import discover_links
from .extraction import clean_html
from .llm import extract_structured_data, set_extraction_status
from .search import search_leadership, search_person_linkedin
from .schemas import CompanyIntelligence, Leader
from .logger import get_logger
from .config import MAX_PAGES_PER_DOMAIN, ENABLE_SERPAPI

logger = get_logger(__name__)

async def process_domain(domain: str, browser_manager: BrowserManager) -> CompanyIntelligence:
    """
    Orchestrates automated link discovery, layered subpage crawling, content cleaning,
    LLM structured extraction, and conditional SerpAPI search for a single domain.
    """
    logger.info(f"Starting processing for {domain}")
    
    # Normalize domain
    if not domain.startswith("http"):
        base_url = f"https://{domain}"
    else:
        base_url = domain
        domain = domain.replace("https://", "").replace("http://", "")

    collected_text: Dict[str, str] = {}
    mailto_by_page: Dict[str, List[str]] = {}
    visited_urls: Set[str] = set()
    
    # 1. Visit homepage
    home_res: PageResult = await browser_manager.get_page_content(base_url)
    visited_urls.add(base_url)

    if not home_res.html:
        logger.error(f"Could not load homepage for {domain} (Status: {home_res.status})")
        return CompanyIntelligence(
            domain=domain,
            company_name=domain,
            extraction_status="Failed - Homepage unreachable",
        )

    if home_res.blocked:
        return CompanyIntelligence(
            domain=domain,
            company_name=domain,
            extraction_status="Failed - Homepage blocked the request",
        )

    home_text = clean_html(home_res.html)
    collected_text[home_res.final_url] = home_text
    visited_urls.add(home_res.final_url)
    
    # Extract links & mailto emails from homepage
    page_links, mailtos = discover_links(home_res.final_url, home_res.html)
    mailto_by_page[home_res.final_url] = mailtos

    # Queue for visiting subpages (including bounded second-hop discovery)
    link_queue: deque[str] = deque(page_links)
    visited_count = 1

    while link_queue and visited_count < MAX_PAGES_PER_DOMAIN:
        link = link_queue.popleft()
        if link in visited_urls:
            continue

        visited_urls.add(link)
        sub_res: PageResult = await browser_manager.get_page_content(link)
        visited_count += 1
        if not sub_res.html or sub_res.blocked or sub_res.final_url in collected_text:
            continue

        visited_urls.add(sub_res.final_url)
        collected_text[sub_res.final_url] = clean_html(sub_res.html)
        sub_links, mailto_by_page[sub_res.final_url] = discover_links(sub_res.final_url, sub_res.html)
        for sub_link in sub_links:
            if sub_link not in visited_urls and sub_link not in link_queue:
                link_queue.append(sub_link)

    logger.info("Collected %s pages for %s", len(collected_text), domain)
    intel = await extract_structured_data(domain, collected_text, mailto_by_page)

    if ENABLE_SERPAPI and intel.company_name != domain:
        if not intel.leadership:
            for result in await search_leadership(intel.company_name):
                if result.linkedin_url:
                    intel.leadership.append(Leader(
                        name=result.name,
                        role=result.role,
                        linkedin_url=result.linkedin_url,
                        source_url=result.linkedin_url,
                        grounded=False,
                    ))
            if intel.leadership:
                set_extraction_status(intel)
        else:
            missing_profiles = [leader for leader in intel.leadership if not leader.linkedin_url]
            for leader in missing_profiles[:3]:
                leader.linkedin_url = await search_person_linkedin(leader.name, intel.company_name)

    logger.info(f"Finished processing {domain}. Status: {intel.extraction_status}")
    return intel

