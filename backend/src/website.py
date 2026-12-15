"""Collect first-party facts before the model's character limit is applied."""
import json
import re
from urllib.parse import urlsplit

from bs4 import BeautifulSoup, Comment

from .schemas import Leader
from .search import linkedin_profile_url

ROLE = re.compile(
    r"^(?:co[- ]?founder|founder|ceo|cto|coo|cfo|cmo|cio|cpo|cro|chief [\w &-]+ officer|"
    r"(?:managing |executive )?director|president|head of [\w &-]+|(?:vice president|vp)(?: of)? [\w &-]+)"
    r"(?:\s*(?:&|,|and|/)\s*(?:co[- ]?founder|founder|c[a-z]o|president|chief [\w &-]+ officer))*$",
    re.I,
)
TEAM = re.compile(r"\b(?:team|leadership|founders?|people|management|executives?|directors?|staff)\b", re.I)
EXCLUDED = re.compile(r"testimonial|customer|client|review|speaker|partner|alumni|former|advisor|investor", re.I)
NAME_STOP = re.compile(r"\b(?:our|about|team|contact|founders?|management|read|view|meet|executive|leadership|customer|learn|profile|chief|company|director|officer|president|head|support)\b", re.I)
PERSON_NAME = re.compile(r"(?:Dr\.? |Prof\.? )?[^\W\d_][\w.'’\-]*(?: [^\W\d_][\w.'’\-]*){1,5}", re.UNICODE)


def person_key(name: str) -> str:
    return re.sub(r"^(?:dr|prof)\.?\s+", "", name.casefold()).strip()


def _short(value, limit: int) -> str:
    text = " ".join(value.split()) if isinstance(value, str) else ""
    return text if len(text) <= limit else ""


def _profile(links) -> str | None:
    urls = {linkedin_profile_url(link) for link in links if isinstance(link, str)}
    urls.discard(None)
    return urls.pop() if len(urls) == 1 else None


def _organization(soup, host):
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            data = json.loads(script.string or "")
        except (ValueError, RecursionError):
            continue
        nodes = data if isinstance(data, list) else [data]
        if isinstance(data, dict) and isinstance(data.get("@graph"), list):
            nodes = data["@graph"]
        for node in nodes:
            if not isinstance(node, dict):
                continue
            kind = node.get("@type")
            types = kind if isinstance(kind, list) else [kind]
            if not any(isinstance(t, str) and (t.endswith("Organization") or t in ("Corporation", "LocalBusiness")) for t in types):
                continue
            try:
                url = node.get("url") or node.get("@id") or ""
                if not isinstance(url, str):
                    continue
                owner = urlsplit(url).hostname
            except ValueError:
                continue
            if owner and owner.removeprefix("www.") != host.removeprefix("www."):
                continue
            return node
    return {}


def _people_from_schema(org, url):
    for field in ("founder", "founders", "employee", "member"):
        entries = org.get(field, [])
        for entry in entries if isinstance(entries, list) else [entries]:
            if not isinstance(entry, dict) or entry.get("@type", "Person") != "Person":
                continue
            name = _short(entry.get("name"), 90)
            role = _short(entry.get("jobTitle"), 90) or ("Founder" if field.startswith("founder") else "")
            links = entry.get("sameAs", [])
            if name and role and not EXCLUDED.search(role) and PERSON_NAME.fullmatch(name):
                yield Leader(name=name, role=role, source_url=url,
                             linkedin_url=_profile(links if isinstance(links, list) else [links]))


def _people_from_cards(soup, url):
    team_page = bool(TEAM.search(urlsplit(url).path.replace("-", " ")))
    for role_node in soup.find_all(string=lambda value: value and len(value) <= 120 and ROLE.fullmatch(value.strip())):
        role = _short(role_node, 90)
        if not role or isinstance(role_node, Comment):
            continue
        section = role_node.find_parent(["section", "article"])
        heading = section.find(["h1", "h2", "h3"]) if section else None
        if heading is None:
            heading = role_node.find_previous(["h1", "h2"])
        title = heading.get_text(" ", strip=True) if heading else ""
        context = " ".join(str(node.get("id", "")) + " " + " ".join(node.get("class", []))
                           for node in role_node.parents if node.name not in ("html", "body"))[:1200]
        if EXCLUDED.search(title + " " + context) or role_node.find_parent("blockquote"):
            continue
        if not (team_page or TEAM.search(title) or TEAM.search(context.replace("-", " "))):
            continue
        for card in role_node.parents:
            if card.name in ("section", "main", "body", "html"):
                break
            parts = list(card.stripped_strings)
            if len(parts) < 2:
                continue
            if len(parts) > 24 or len(" ".join(parts)) > 800 or sum(bool(ROLE.fullmatch(p)) for p in parts) != 1:
                break
            if role_node.strip() not in parts:
                break
            index = parts.index(role_node.strip())
            if not index:
                continue
            name = _short(parts[index - 1], 90)
            if not PERSON_NAME.fullmatch(name) or NAME_STOP.search(name):
                break
            # A social link often sits beside, not inside, the name and title.
            outer = card.parent
            if outer and outer.name in ("div", "li", "article", "a") and len(outer.get_text()) < 800:
                if sum(bool(ROLE.fullmatch(p)) for p in outer.stripped_strings) == 1:
                    card = outer
            links = [link["href"] for link in card.select("a[href]")]
            if card.name == "a":
                links.append(card.get("href"))
            yield Leader(name=name, role=role, source_url=url, linkedin_url=_profile(links))
            break


def site_facts(html: str, url: str) -> tuple[str, str, list[Leader]]:
    soup = BeautifulSoup(html, "html.parser")
    org = _organization(soup, urlsplit(url).hostname or "")

    def meta(selector, limit):
        tag = soup.select_one(selector)
        return _short(tag.get("content"), limit) if tag else ""

    name = _short(org.get("name"), 120) or meta('meta[property="og:site_name"]', 120)
    summary = _short(org.get("description"), 500) or meta('meta[name="description"],meta[property="og:description"]', 500)
    for node in soup.select("script,style,noscript,template,nav,footer,[hidden],[aria-hidden=true]"):
        node.decompose()
    if len(summary) < 35:
        summary = next((text for p in soup.select("p")
                        if len(text := _short(p.get_text(" ", strip=True), 500)) >= 50
                        and not re.search(r"cookie|privacy policy|sign in|subscribe", text, re.I)), "")
    people = {}
    for person in [*_people_from_cards(soup, url), *_people_from_schema(org, url)]:
        key = person_key(person.name)
        existing = people.setdefault(key, person)
        if not existing.linkedin_url:
            existing.linkedin_url = person.linkedin_url
    return name, summary, list(people.values())
