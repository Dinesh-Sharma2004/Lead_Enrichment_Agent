"""Bind published outreach channels to a specific person, retaining the source."""
import re
from collections import Counter
from urllib.parse import unquote

from .schemas import CompanyIntelligence, ContactPoint, Leader
from .search import linkedin_profile_url

EMAIL = re.compile(r"[\w.+-]+@(?:[\w-]+\.)+[a-zA-Z]{2,63}")
PHONE = re.compile(r"\+?[\d(][\d(). -]{5,}[\d)]")
SHARED = re.compile(
    r"^(?:hello|team|sales|press|pr|info|contact|support|office|admin|help|careers|"
    r"jobs|hr|media|marketing|enquiries|inquiries|business|general|reception|legal|"
    r"privacy|security|no-?reply|partners|partnerships)(?:[.+_-].*)?@", re.I,
)


def contact_key(point: ContactPoint) -> str:
    if point.type == "Phone":
        return re.sub(r"\D", "", point.value)
    return point.value.casefold()


def _link_contact(link: str, url: str) -> ContactPoint | None:
    scheme, _, value = link.partition(":")
    value = unquote(value.split("?")[0]).strip()
    if scheme.lower() == "mailto" and EMAIL.fullmatch(value):
        return ContactPoint(type="Email", value=value, source_url=url)
    if scheme.lower() == "tel" and PHONE.fullmatch(value) and 7 <= sum(c.isdigit() for c in value) <= 15:
        return ContactPoint(type="Phone", value=value, source_url=url)
    return None


def attach_contacts(person: Leader, links: list, text: str = "") -> None:
    """Only called with one person's bounded card or structured Person object."""
    links = [link.strip() for link in links if isinstance(link, str)]
    profiles = {linkedin_profile_url(link) for link in links}
    profiles.discard(None)
    if len(profiles) == 1:
        person.linkedin_url = profiles.pop()
        person.linkedin_source_url = person.source_url

    for email in EMAIL.findall(text):
        links.append("mailto:" + email)
    for match in re.finditer(r"\b(?:phone|tel|mobile|direct|call)\s*:?\s*(\+?[\d(][\d(). -]{5,}[\d)])", text, re.I):
        links.append("tel:" + match[1])

    points = {}
    for link in links:
        point = _link_contact(link, person.source_url)
        if point:
            points.setdefault(contact_key(point), point)
    person.contact_points = list(points.values())


def roles_match(expected: str, actual: str) -> bool:
    def normalize(role):
        role = re.sub(r"\bco[ -]?founder\b", "founder", role.casefold())
        role = re.sub(r"\bvice president\b", "vp", role)
        role = re.sub(r"\bchief (executive|technology|financial|marketing|revenue|operating|information) officer\b",
                      lambda match: "c" + match[1][0] + "o", role)
        parts = re.split(r"\s*(?:\band\b|&|/|,)\s*", role)
        return {part for part in parts if part}

    a, b = normalize(expected), normalize(actual)
    if not a or not b:
        return False
    if a == b:
        return True
    # "Founder and CEO" and "Founder and CTO" are different jobs.
    return (a - {"founder"} == b - {"founder"}) or (a == {"founder"} and "founder" in b)


def merge_person(target: Leader, other: Leader) -> None:
    # Preserve a more specific designation even when the homepage schema only says Founder.
    if target.role.casefold() in ("founder", "co-founder", "cofounder") and len(other.role) > len(target.role):
        target.role, target.source_url = other.role, other.source_url
    if not target.linkedin_url and other.linkedin_url:
        target.linkedin_url = other.linkedin_url
        target.linkedin_source_url = other.linkedin_source_url or other.source_url
        target.linkedin_grounded = other.linkedin_grounded
    known = {contact_key(point) for point in target.contact_points}
    for point in other.contact_points:
        if contact_key(point) not in known:
            target.contact_points.append(point)
            known.add(contact_key(point))


def separate_shared_contacts(company: CompanyIntelligence) -> None:
    """Do not present a team inbox, switchboard or repeated profile as personal."""
    shared = {contact_key(point): point for point in company.contact_points}
    owners = Counter(contact_key(point) for leader in company.leadership for point in leader.contact_points)
    profiles = Counter(leader.linkedin_url.split("/in/")[-1].casefold()
                       for leader in company.leadership if leader.linkedin_url)
    for leader in company.leadership:
        if leader.linkedin_url and profiles[leader.linkedin_url.split("/in/")[-1].casefold()] > 1:
            leader.linkedin_url = leader.linkedin_source_url = None
        direct = []
        for point in leader.contact_points:
            key = contact_key(point)
            if owners[key] > 1 or SHARED.match(point.value):
                shared.setdefault(key, point)
            else:
                shared.pop(key, None)
                direct.append(point)
        leader.contact_points = direct
    company.contact_points = list(shared.values())
