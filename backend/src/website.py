"""Collect first-party facts before the model's character limit is applied."""
import json
import re
from urllib.parse import urlsplit

from bs4 import BeautifulSoup, Comment

from .schemas import Leader, ProductOrService
from .offerings import read_offerings
from .contacts import attach_contacts, merge_person, roles_match

ROLE = re.compile(
    r"^(?:co[- ]?founder|founder|ceo|cto|coo|cfo|cmo|cio|cpo|cro|chief [\w &-]+ officer|"
    r"(?:managing |executive |senior )?director(?: of [\w &-]+)?|president(?:, [\w &-]+)?|"
    r"(?:vice )?chair(?:man|woman|person)?|general counsel|(?:senior |lead |principal |staff )?"
    r"(?:(?:software|product|sales|engineering|marketing|operations|account|research|business development|"
    r"customer success|talent acquisition|human resources|growth|partnerships|design|finance|data|ai) )?"
    r"(?:engineer|manager|designer|scientist|researcher|recruiter|specialist|lead|executive)|head of [\w &-]+|(?:vice president|vp)(?: of)? [\w &-]+)"
    r"(?:\s*(?:&|,|and|/)\s*(?:co[- ]?founder|founder|c[a-z]o|president|chief [\w &-]+ officer))*$",
    re.I,
)
TEAM = re.compile(r"\b(?:team|leadership|founders?|people|management|executives?|directors?|staff)\b", re.I)
EXCLUDED = re.compile(r"testimonial|customer.stor|client|review|speaker|partner.logo|alumni|former|advisor|investor", re.I)
NAME_STOP = re.compile(r"\b(?:our|about|team|contact|founders?|management|read|view|meet|executive|leadership|customer|learn|profile|chief|company|director|officer|president|head|support)\b", re.I)
PERSON_NAME = re.compile(r"(?:Dr\.? |Prof\.? )?[^\W\d_][\w.'’\-]*(?: [^\W\d_][\w.'’\-]*){1,5}", re.UNICODE)


def person_key(name: str) -> str:
    return re.sub(r"^(?:dr|prof)\.?\s+", "", name.casefold()).strip().replace("’", "'")


def add_person(people: dict, person: Leader) -> None:
    key = person_key(person.name)
    candidates = people.setdefault(key, [])
    for existing in candidates:
        if (existing.linkedin_url and person.linkedin_url
                and existing.linkedin_url.split("/in/")[-1] != person.linkedin_url.split("/in/")[-1]):
            continue
        emails = {p.value.casefold() for p in person.contact_points if p.type == "Email"}
        prior_emails = {p.value.casefold() for p in existing.contact_points if p.type == "Email"}
        if emails and prior_emails and not emails.intersection(prior_emails):
            continue
        if roles_match(existing.role, person.role) or roles_match(person.role, existing.role):
            merge_person(existing, person)
            return
    candidates.append(person)


def _short(value, limit: int) -> str:
    text = " ".join(value.split()) if isinstance(value, str) else ""
    return text if len(text) <= limit else ""


def _values(value):
    return value if isinstance(value, list) else [value]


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
            by_id = {item["@id"]: item for item in nodes if isinstance(item, dict) and isinstance(item.get("@id"), str)}
            for key in ("founder", "founders", "employee", "member"):
                for entry in _values(node.get(key)):
                    if isinstance(entry, dict) and isinstance(entry.get("@id"), str):
                        entry.update(by_id.get(entry["@id"], {}))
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
            links = [*_values(entry.get("sameAs")), entry.get("url")]
            if name and role and not EXCLUDED.search(role) and PERSON_NAME.fullmatch(name):
                for record in [entry, *_values(entry.get("contactPoint"))]:
                    if not isinstance(record, dict):
                        continue
                    for key, prefix in (("email", "mailto:"), ("telephone", "tel:")):
                        for value in _values(record.get(key)):
                            if isinstance(value, str):
                                links.append(value if value.lower().startswith(prefix) else prefix + value)
                person = Leader(name=name, role=role, source_url=url)
                attach_contacts(person, links)
                yield person


def _people_from_cards(soup, url, company_name):
    def job_title(value):
        if not value or len(value) > 150 or isinstance(value, Comment):
            return ""
        role = " ".join(value.split())
        if company_name:
            suffix = r"(?:,\s*|\s+at\s+|\s+[-–—]\s+)" + re.escape(company_name) + r"$"
            role = re.sub(suffix, "", role, flags=re.I)
        return role if len(role) <= 90 and ROLE.fullmatch(role) else ""

    team_page = bool(TEAM.search(urlsplit(url).path.replace("-", " ")))
    for role_node in soup.find_all(string=job_title):
        role = job_title(role_node)
        context = " ".join(str(node.get("id", "")) + " " + " ".join(node.get("class", []))
                           for node in role_node.parents if node.name not in ("html", "body"))[:1200]
        heading = role_node.find_previous(["h1", "h2", "h3"])
        title = heading.get_text(" ", strip=True) if heading else ""
        # Many sites use a nested section and heading for each individual name.
        for section in role_node.find_parents(["section", "article"], limit=4):
            label = section.find(["h1", "h2", "h3"])
            if label:
                title += " " + label.get_text(" ", strip=True)
        if EXCLUDED.search(title + " " + context) or role_node.find_parent("blockquote"):
            continue
        if not (team_page or TEAM.search(title) or TEAM.search(context.replace("-", " "))):
            continue
        for card in role_node.parents:
            if card.name in ("main", "body", "html"):
                break
            parts = list(card.stripped_strings)
            if len(parts) < 2:
                continue
            if len(parts) > 24 or len(" ".join(parts)) > 800 or sum(bool(job_title(p)) for p in parts) != 1:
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
                if sum(bool(job_title(p)) for p in outer.stripped_strings) == 1:
                    card = outer
            links = [link["href"] for link in card.select("a[href]")]
            if card.name == "a":
                links.append(card.get("href"))
            person = Leader(name=name, role=role, source_url=url)
            attach_contacts(person, links, card.get_text(" ", strip=True))
            yield person
            break


def site_facts(html: str, url: str, company_name: str = "") -> tuple[str, str, list[Leader], list[ProductOrService]]:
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
    for person in [*_people_from_cards(soup, url, company_name or name), *_people_from_schema(org, url)]:
        add_person(people, person)
    members = [person for group in people.values() for person in group]
    return name, summary, members, read_offerings(soup, url)
