import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src import agent, llm
from src.browser import PageResult
from src.schemas import SerpSearchResult
from src.search import _parse_profile

HOME = "https://example.com"
TEAM = HOME + "/team"


@pytest.fixture(autouse=True)
def offline(monkeypatch):
    monkeypatch.setattr(llm, "GROQ_API_KEY", None)
    monkeypatch.setattr(agent, "ENABLE_SERPAPI", False)


def enrich(team, home=""):
    pages = {
        HOME: '<meta property="og:site_name" content="Bright Works"><a href="/team">Team</a>' + home,
        TEAM: team,
    }

    async def get_page(url):
        return PageResult(url, pages[url])

    return asyncio.run(agent.process_domain("example.com", SimpleNamespace(get_page_content=get_page)))


def test_contacts_stay_with_the_published_person_and_source():
    result = enrich("""
      <article><h3>Sam Lee</h3><p>Head of Sales</p>
        <a href="mailto:sam%40example.com?subject=Hi">sam@example.com</a>
        <a href="tel:+1-202-555-0123">Call</a></article>
      <article><h3>Jo Green</h3><p>Engineering Manager</p>
        <span>jo@example.com</span><span>Direct: (202) 555-0124</span></article>
      <footer><a href="mailto:team@example.com">Team</a></footer>
    """)
    assert [(p.name, p.role) for p in result.leadership] == [
        ("Sam Lee", "Head of Sales"), ("Jo Green", "Engineering Manager"),
    ]
    sam, jo = result.leadership
    assert [(c.type, c.value, c.source_url) for c in sam.contact_points] == [
        ("Email", "sam@example.com", TEAM), ("Phone", "+1-202-555-0123", TEAM),
    ]
    assert [c.value for c in jo.contact_points] == ["jo@example.com", "(202) 555-0124"]
    assert [c.value for c in result.contact_points] == ["team@example.com"]


def test_shared_channels_and_company_links_are_never_direct():
    result = enrich("""
      <div>Sam Lee<span>CEO</span><a href="mailto:sales@example.com">Sales</a>
        <a href="tel:2025550100">Call</a><a href="https://linkedin.com/in/shared">LinkedIn</a></div>
      <div>Jo Green<span>CTO</span>
        <a href="tel:202-555-0100">Call</a><a href="https://www.linkedin.com/in/shared/">LinkedIn</a></div>
      <div>Pat Doe<span>Engineer</span><a href="https://linkedin.com/company/bright">Profile</a></div>
    """)
    assert len(result.leadership) == 3
    assert not any(p.contact_points or p.linkedin_url for p in result.leadership)
    assert {c.value for c in result.contact_points} == {"sales@example.com", "2025550100"}


def test_merges_structured_person_with_team_role_preserving_sources():
    result = enrich("""
        <div><h3>Dr. Sam Lee</h3><p>Co-founder and CEO, Bright Works</p>
        <a href="https://www.linkedin.com/in/sam-lee?trk=test">Profile</a></div>
    """, """
        <script type="application/ld+json">{"@graph":[
          {"@type":"Organization","name":"Bright Works","founder":{"@id":"#sam"}},
          {"@type":"Person","@id":"#sam","name":"Sam Lee","email":"sam@example.com",
           "contactPoint":{"telephone":"+1 202 555 0100"}},
          {"@type":"Person","name":"Other Person","email":"other@example.com"}
        ]}</script>
    """)
    person, = result.leadership
    assert person.role == "Co-founder and CEO"
    assert person.linkedin_url == "https://www.linkedin.com/in/sam-lee"
    assert person.source_url == person.linkedin_source_url == TEAM
    assert [(p.value, p.source_url) for p in person.contact_points] == [
        ("sam@example.com", HOME), ("+1 202 555 0100", HOME),
    ]


def test_automatic_lookup_only_fills_missing_unique_profiles(monkeypatch):
    def profile(name, slug):
        return SerpSearchResult(name=name, role="CEO", linkedin_url="https://linkedin.com/in/" + slug)

    async def find(name, company):
        assert company == "Bright Works"
        if name == "Sam Lee":
            return [profile("Sam Lee", "sam"), profile("Another Person", "other")]
        return [profile("Jo Green", "jo"), profile("Jo Green", "another-jo")]

    search = AsyncMock(side_effect=find)
    monkeypatch.setattr(agent, "ENABLE_SERPAPI", True)
    monkeypatch.setattr(agent, "search_person_linkedin", search)
    result = enrich("""
      <section><h2>Our team</h2>
      <div>Sam Lee<span>CEO</span></div>
      <div>Jo Green<span>CTO</span></div>
      <div>Pat Doe<span>Sales Manager</span><a href="https://linkedin.com/in/pat">Profile</a></div>
      </section>
    """)
    assert search.await_count == 2
    sam, jo, pat = result.leadership
    assert sam.linkedin_url == "https://linkedin.com/in/sam"
    assert not sam.linkedin_grounded and sam.grounded
    assert not jo.linkedin_url
    assert pat.linkedin_url == "https://linkedin.com/in/pat" and pat.linkedin_grounded


@pytest.mark.parametrize("title", [
    "Sam Lee - CTO at Other Labs | LinkedIn", "Sam Lee - Former CEO - Bright Works | LinkedIn",
    "Sam Lee - Bright Works Agency | LinkedIn",
])
def test_known_person_search_still_requires_current_company(title):
    assert _parse_profile(title, "https://linkedin.com/in/sam", "Bright Works", known_person=True) is None


def test_namesakes_keep_separate_roles_emails_and_do_not_trigger_search(monkeypatch):
    lookup = AsyncMock()
    monkeypatch.setattr(agent, "ENABLE_SERPAPI", True)
    monkeypatch.setattr(agent, "search_person_linkedin", lookup)
    result = enrich("""
        <article>Jo Green<span>Sales Manager</span><a href="mailto:jo1@example.com">Email</a></article>
        <article>Jo Green<span>Engineer</span><a href="mailto:jo2@example.com">Email</a></article>
    """)
    assert [(p.role, p.contact_points[0].value) for p in result.leadership] == [
        ("Sales Manager", "jo1@example.com"), ("Engineer", "jo2@example.com"),
    ]
    lookup.assert_not_awaited()


def test_profile_requires_matching_role_and_company():
    result = enrich("<div>Pat Lee<span>Co-founder and CEO</span></div>")
    url = "https://linkedin.com/in/pat"
    mismatch = _parse_profile("Pat Lee - CTO at Bright Works", url, "Bright Works", known_person=True)
    agent.apply_profiles(result, [mismatch])
    assert result.leadership[0].linkedin_url is None
    assert _parse_profile("Pat Lee - CEO", url, "Bright Works", known_person=True,
                          snippet="Pat Lee. CEO. Bright Works Agency.") is None
    match = _parse_profile("Pat Lee - Chief Executive Officer", url, "Bright Works", known_person=True,
                           snippet="Pat Lee. Chief Executive Officer. Bright Works. London.")
    agent.apply_profiles(result, [match])
    assert result.leadership[0].linkedin_url == url
    assert not result.leadership[0].linkedin_grounded


def test_catalog_descriptions_are_paired_with_their_own_products():
    result = enrich("", """
        <section id="products"><h2>Products</h2>
          <a href="/tools/invoices?ref=track" aria-labelledby="a" aria-describedby="b">
            <span id="a">Invoices</span><span id="b">Generate reports for tax filings.</span>
          </a>
          <article><h3>Budget</h3><p>Plan monthly expenses.</p><a href="https://other.example/b">Open</a></article>
          <button><span>Budget</span><span>Monthly expenses</span></button>
        </section>
        <section><h2>Our projects</h2>
          <article><h3>Greenhouse</h3><p>Tracks changes in workplace energy use.</p></article>
        </section>
        <section id="customer-stories"><h3>Unrelated</h3><p>This belongs to another business.</p></section>
    """)
    assert {p.name: (p.description, p.product_url) for p in result.products_services} == {
        "Invoices": ("Generate reports for tax filings.", HOME + "/tools/invoices"),
        "Budget": ("Plan monthly expenses.", None),
        "Greenhouse": ("Tracks changes in workplace energy use.", None),
    }
    assert all(p.source_url == HOME for p in result.products_services)


def test_project_directory_is_crawled_and_counts_as_a_result():
    pages = {
        HOME: '<a href="/projects">Projects</a>',
        HOME + "/projects": '<article><h3>Beacon</h3><p>Monitors warehouse inventory.</p></article>',
    }

    async def get_page(url):
        return PageResult(url, pages[url])

    result = asyncio.run(agent.process_domain("example.com", SimpleNamespace(get_page_content=get_page)))
    assert result.extraction_status == "Complete"
    assert result.products_services[0].name == "Beacon"
    assert result.products_services[0].source_url == HOME + "/projects"
