import asyncio
from threading import get_ident
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from aiohttp.resolver import ThreadedResolver

from src import agent, browser, llm
from src.browser import BrowserManager, PageResult
from src.network import PublicResolver, domain_name, source_url
from src.website import site_facts

HOME = "https://example.com/"


def test_enrichment_reuses_page_text_and_parses_off_event_loop(monkeypatch):
    monkeypatch.setattr(llm, "GROQ_API_KEY", None)
    monkeypatch.setattr(agent, "ENABLE_SERPAPI", False)
    manager = BrowserManager()
    page = PageResult(HOME, '<title>Example</title><main>Example Labs builds research software.</main>')
    monkeypatch.setattr(manager, "_fetch", AsyncMock(return_value=page))
    monkeypatch.setattr(agent, "clean_html", MagicMock(side_effect=AssertionError("Page already cleaned")))
    loop_thread = get_ident()
    workers = {}

    def observe(module, name):
        original = getattr(module, name)

        def tracked(*args):
            workers[name] = get_ident()
            return original(*args)

        monkeypatch.setattr(module, name, tracked)

    observe(browser, "inspect_page")
    observe(agent, "site_facts")
    observe(agent, "discover_links")
    asyncio.run(agent.process_domain("example.com", manager))
    assert "Example Labs" in page.text
    assert set(workers) == {"inspect_page", "site_facts", "discover_links"}
    assert loop_thread not in workers.values()


def test_late_team_survives_model_failure_and_redirect(monkeypatch):
    monkeypatch.setattr(llm, "GROQ_API_KEY", None)
    monkeypatch.setattr(agent, "ENABLE_SERPAPI", True)
    search = AsyncMock(return_value=[])
    monkeypatch.setattr(agent, "search_person_linkedin", search)
    html = """
    <meta property="og:site_name" content="Example Labs">
    <meta name="description" content="Example Labs builds software for research teams.">
    <main>{}</main>
    <section><h2>Our team</h2>
    <div><div>Dr. Jo Smith</div><div> Co-founder </div>
      <a href="https://linkedin.com/company/example">Social</a></div>
    <div><div><h3>Jay Doe</h3><span>CEO</span></div>
      <a href="https://linkedin.com/in/jay?trk=company">Profile</a></div>
    <div><span>Jo Smith</span><span>Co-founder</span></div>
    </section>
    <section><h2>Customer testimonials</h2><div>Pat Smith<span>CEO</span></div></section>
    <footer>hello@example.com</footer>
    """.format("Product content " * 1800)
    browser = SimpleNamespace(get_page_content=AsyncMock(return_value=PageResult(HOME, html)))
    result = asyncio.run(agent.process_domain("https://example.org/?private=true", browser))
    browser.get_page_content.assert_awaited_once_with("https://example.org")
    assert result.extraction_status == "Complete"
    assert result.company_name == "Example Labs"
    assert result.company_overview == "Example Labs builds software for research teams."
    assert result.overview_source_url == HOME
    assert result.contact_points[0].value == "hello@example.com"
    assert [(p.name, p.role, p.linkedin_url, p.source_url) for p in result.leadership] == [
        ("Dr. Jo Smith", "Co-founder", None, HOME),
        ("Jay Doe", "CEO", "https://linkedin.com/in/jay", HOME),
    ]
    search.assert_awaited_once_with("Dr. Jo Smith", "Example Labs")


def test_unconfigured_providers_do_not_block_website_results(monkeypatch):
    monkeypatch.setattr(agent, "ENABLE_SERPAPI", False)
    monkeypatch.setattr(llm, "GROQ_API_KEY", None)
    model, search = MagicMock(), AsyncMock()
    monkeypatch.setattr(llm.groq, "AsyncGroq", model)
    monkeypatch.setattr(agent, "search_leadership", search)
    page = PageResult(HOME, '<meta property="og:site_name" content="Example Labs">'
                           '<p>Example Labs publishes software that research teams use to study weather.</p>')
    browser = SimpleNamespace(get_page_content=AsyncMock(return_value=page))
    result = asyncio.run(agent.process_domain("example.com", browser))
    assert result.company_overview.startswith("Example Labs")
    assert result.leadership == []
    model.assert_not_called()
    search.assert_not_awaited()


def test_second_hop_team_precedes_product_pages(monkeypatch):
    monkeypatch.setattr(agent, "MAX_PAGES_PER_DOMAIN", 3)
    monkeypatch.setattr(llm, "GROQ_API_KEY", None)
    monkeypatch.setattr(agent, "ENABLE_SERPAPI", False)
    pages = {
        HOME.rstrip("/"): '<a href="/products">Products</a><a href="/about-us?ref=tracking">About</a>',
        HOME + "about-us": '<a href="/people">People</a><a href="https://other.com/team">Other</a>',
        HOME + "people": '<div><h3>Sam Jones</h3><span>CEO</span></div>',
    }

    async def get(url):
        return PageResult(url, pages[url])

    result = asyncio.run(agent.process_domain("example.com", SimpleNamespace(get_page_content=get)))
    assert result.all_processed_urls == list(pages)
    assert result.leadership[0].name == "Sam Jones"


def test_structured_organization_ignores_other_companies():
    html = """
    <script type="application/ld+json">{"@graph":[
        {"@type":"Organization","url":"https://another.com","name":"Other"},
        {"@type":"Organization","url":"https://example.com","name":"Example",
        "founder":{"@type":"Person","name":"Pat Lee","sameAs":["https://linkedin.com/in/pat"]}}
    ]}</script>"""
    name, _, people, _ = site_facts(html, HOME)
    assert name == "Example"
    assert people[0].role == "Founder"
    assert people[0].linkedin_url == "https://linkedin.com/in/pat"


def test_model_passage_keeps_late_team_in_budget():
    text = "Start " + "word " * 1000 + "Jo Smith, Founder" + " end" * 1000
    passage = llm._model_passage(text, 1000)
    assert passage.startswith("Start ") and "Jo Smith, Founder" in passage
    assert len(passage) <= 1000


@pytest.mark.parametrize("value", [
    "localhost", "example.internal", "https://user:secret@example.com", "ftp://example.com",
    "127.0.0.1", "https://[::1]/", "example.com:8080", "https://example.com\\@another.com",
])
def test_rejects_invalid_addresses_without_echoing_input(value):
    with pytest.raises(ValueError) as error:
        domain_name(value)
    assert value not in str(error.value)


def test_source_removes_query_and_fragment():
    assert source_url(HOME + "team?token=secret#staff") == HOME + "team"


def test_redirect_is_revalidated_before_request():
    response = MagicMock(status=302, headers={"Location": "https://127.0.0.1/team"})
    response.url.scheme = "https"
    session = MagicMock()
    session.get.return_value.__aenter__.return_value = response
    with pytest.raises(ValueError):
        asyncio.run(BrowserManager()._fetch(session, HOME, 1000))
    session.get.assert_called_once_with(HOME, allow_redirects=False)


def test_resolver_rejects_mixed_public_and_private_results(monkeypatch):
    monkeypatch.setattr(ThreadedResolver, "resolve", AsyncMock(return_value=[
        {"host": "1.1.1.1"}, {"host": "::ffff:127.0.0.1"},
    ]))

    async def check():
        with pytest.raises(OSError):
            await PublicResolver().resolve("example.com")

    asyncio.run(check())
