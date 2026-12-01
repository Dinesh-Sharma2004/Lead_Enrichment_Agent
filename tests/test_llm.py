import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import groq
import httpx
import pytest

from src import llm
from src.agent import process_domain
from src.browser import PageResult
from src.search import _parse_profile

HOME = "https://example.com"
ABOUT = f"{HOME}/about"
CONTACT = f"{HOME}/contact"


def test_extraction_tool_requests_evidence_without_public_output_metadata():
    properties = llm.get_extraction_tool_schema()["properties"]
    assert properties["company_overview"]["required"] == ["text", "source_url"]
    assert "evidence" in properties["leadership"]["items"]["required"]
    assert "llm_confidence_score" in properties
    assert "confidence_rationale" not in properties
    assert "total_tokens_used" not in properties


def mock_extraction(monkeypatch, arguments):
    response = SimpleNamespace(
        usage=SimpleNamespace(prompt_tokens=100, completion_tokens=50),
        choices=[SimpleNamespace(message=SimpleNamespace(tool_calls=[SimpleNamespace(
            function=SimpleNamespace(name="extract_company_intelligence", arguments=arguments),
        )]))],
    )
    request = AsyncMock(return_value=response)
    monkeypatch.setattr(llm, "GROQ_API_KEY", "test-key")
    monkeypatch.setattr(llm, "_call_groq_with_retry", request)
    return request


def test_extraction_keeps_cited_passages_and_drops_unsupported_claims(monkeypatch):
    valid_product = {
        "name": "Reports",
        "description": "Reports exports invoices.",
        "evidence": "Reports exports invoices.",
        "source_url": ABOUT,
    }
    valid_leader = {
        "name": "Jo Smith", "role": "CEO", "evidence": "Jo Smith, CEO",
        "source_url": ABOUT, "linkedin_url": "https://linkedin.com/in/unrelated",
    }
    request = mock_extraction(monkeypatch, json.dumps({
        "company_name": {"text": "Example Works", "source_url": HOME},
        "company_overview": {"text": "Example Works builds accounting software.", "source_url": HOME},
        "target_audience": {"text": "For retailers.", "source_url": HOME},
        "products_services": [None, valid_product, valid_product, {**valid_product, "name": "Made Up"}],
        "leadership": [{**valid_leader, "evidence": "Jo Smith, Founder"}, valid_leader, valid_leader],
        "contact_points": [
            {"value": "missing@example.com", "source_url": CONTACT},
            {"value": "sales@example.com", "source_url": HOME},
            {"value": "team@example.com", "source_url": ABOUT},
            {"value": "o@example.com", "source_url": ABOUT},
        ],
        "llm_confidence_score": 0.92,
        "confidence_rationale": "Invented rationale.",
    }))
    intel = asyncio.run(llm.extract_structured_data(
        "example.com",
        {
            HOME: "Example Works\nbuilds accounting software.",
            ABOUT: "For retailers. Reports exports invoices. Jo Smith, CEO. Write to team@example.com.",
            CONTACT: "",
        },
        {CONTACT: ["sales@example.com", "SALES@example.com"]},
    ))
    assert intel.company_name == "Example Works"
    assert intel.overview_source_url == HOME
    assert intel.target_audience == intel.target_audience_source_url == ""
    assert [item.name for item in intel.products_services] == ["Reports"]
    assert [(item.name, item.linkedin_url) for item in intel.leadership] == [("Jo Smith", None)]
    assert [(item.value, item.source_url) for item in intel.contact_points] == [
        ("sales@example.com", CONTACT), ("team@example.com", ABOUT),
    ]
    assert intel.confidence_score == intel.heuristic_confidence_score == 0.9
    assert intel.confidence_rationale == ""
    assert intel.extraction_status == "Partial - Missing audience"
    assert intel.total_tokens_used == 150
    payload = json.loads(request.call_args.kwargs["messages"][1]["content"])
    assert {page["source_url"] for page in payload["pages"]} == {HOME, ABOUT}


@pytest.mark.parametrize("arguments", ["{", "[]", '{"company_overview": {"text": "Invented"}}'])
def test_bad_model_data_preserves_real_contacts(monkeypatch, arguments):
    mock_extraction(monkeypatch, arguments)
    intel = asyncio.run(llm.extract_structured_data(
        "example.com", {CONTACT: "Contact us"}, {CONTACT: ["info@example.com"]},
    ))
    assert intel.extraction_status.startswith("Partial")
    assert intel.llm_confidence_score == intel.confidence_score == 0
    assert intel.heuristic_confidence_score == 0.2
    assert intel.company_overview == intel.overview_source_url == ""
    assert intel.contact_points[0].source_url == CONTACT


def test_crawl_keeps_footer_email_on_empty_text_page_without_model(monkeypatch):
    monkeypatch.setattr(llm, "GROQ_API_KEY", None)
    browser = SimpleNamespace(get_page_content=AsyncMock(side_effect=[
        PageResult(HOME, '<p>Example Works</p><nav><a href="/contact">Contact</a></nav>'),
        PageResult(CONTACT, '<footer><a href="mailto:sales@example.com">Sales</a></footer>'),
    ]))
    intel = asyncio.run(process_domain("example.com", browser))
    assert intel.extraction_status == "Partial - Model unavailable"
    assert intel.all_processed_urls == [HOME, CONTACT]
    assert intel.contact_points[0].source_url == CONTACT


def test_model_authentication_failure_preserves_crawled_sources(monkeypatch):
    request = mock_extraction(monkeypatch, "{}")
    request.side_effect = groq.AuthenticationError(
        "Provider rejected the credential",
        response=httpx.Response(401, request=httpx.Request("POST", "https://api.groq.com")),
        body=None,
    )
    intel = asyncio.run(llm.extract_structured_data("example.com", {HOME: "Example Works"}))
    assert intel.extraction_status == "Failed - Groq authentication failed. Check GROQ_API_KEY."
    assert intel.all_processed_urls == [HOME]


@pytest.mark.parametrize(("title", "url"), [
    ("Jo Smith - CEO at Another Company | LinkedIn", "https://linkedin.com/in/jo"),
    ("Jo Smith - Former CEO at Example Works | LinkedIn", "https://linkedin.com/in/jo"),
    ("Jo Smith - CEO at Example Works | LinkedIn", "https://linkedin.com.evil.test/in/jo"),
])
def test_leadership_search_rejects_unrelated_results(title, url):
    assert _parse_profile(title, url, "Example Works") is None


def test_leadership_search_returns_profile_url_as_evidence():
    result = _parse_profile("Jo Smith - CEO at Example Works | LinkedIn", "https://linkedin.com/in/jo?trk=search", "Example Works")
    assert result.name == "Jo Smith"
    assert result.role == "CEO"
    assert result.linkedin_url == "https://linkedin.com/in/jo"
