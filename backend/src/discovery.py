import re
from urllib.parse import unquote, urljoin, urlsplit

from bs4 import BeautifulSoup
from .network import source_url

PRIORITIES = [
    re.compile(r"\b(?:team|people|leadership|founders?|executives?|staff|directors?)\b"),
    re.compile(r"\b(?:about|company|who-we-are|our-story)\b"),
    re.compile(r"\b(?:contact|connect|get-in-touch)\b"),
    re.compile(r"\b(?:projects?|products?|services?|solutions?|features?|pricing)\b"),
]
SKIP = re.compile(r"/(?:login|sign-?in|sign-?up|register|logout|account|reset|delete|unsubscribe|checkout)\b|\.(?:pdf|zip|png|jpg|svg)$", re.I)


def link_priority(url: str) -> tuple[int, int, str]:
    path = urlsplit(url).path.lower().replace("_", "-")
    if urlsplit(url).hostname.split(".")[0] in {"docs", "support", "help", "blog", "status"}:
        return len(PRIORITIES), len(path), url
    # A product guide about risk management isn't a management directory.
    if path.rstrip("/").endswith(("/management", "/newsroom/information", "/newsroom/about", "/press/leadership")):
        return 0, len(path), url
    if path.rstrip("/").endswith(("/products", "/projects", "/portfolio", "/our-work")):
        return 1, len(path), url
    if path.rstrip("/").endswith(("/newsroom", "/press", "/media-kit")):
        return 1, len(path), url
    if path in ("", "/") and urlsplit(url).hostname.split(".")[0] in {"team", "people", "research", "leadership"}:
        return 1, len(path), url
    if re.search(r"/(?:guides|blog|customers|news|docs|tutorials|jobs)/", path):
        return len(PRIORITIES), len(path), url
    rank = next((i for i, pattern in enumerate(PRIORITIES) if pattern.search(path)), len(PRIORITIES))
    return rank, len(path), url


def same_site(base_url: str, url: str) -> bool:
    host = urlsplit(base_url).hostname.removeprefix("www.")
    target = urlsplit(url).hostname
    return bool(target and (target == host or target.endswith("." + host)))


def discover_links(base_url: str, html: str) -> tuple[list[str], list[str]]:
    soup = BeautifulSoup(html, "html.parser")
    links, emails = set(), set()
    host = urlsplit(base_url).hostname.removeprefix("www.")
    for tag in soup.select("script,style,template,noscript,[hidden],[aria-hidden=true]"):
        tag.decompose()
    for tag in soup.select("footer,address,main,body" if link_priority(base_url)[0] == 2 else "footer,address"):
        for address in re.findall(r"[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}", tag.get_text(" ", strip=True)):
            if address.lower().endswith("@" + host):
                emails.add(address)
    for tag in soup.select("a[href]"):
        href = tag["href"].strip()
        if href.lower().startswith("mailto:"):
            email = unquote(href[7:].split("?")[0]).strip()
            if re.fullmatch(r"[^\s@,;]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", email):
                emails.add(email)
            continue
        if not href or href.startswith("#"):
            continue
        try:
            url = source_url(urljoin(base_url, href))
        except ValueError:
            continue
        parts = urlsplit(url)
        if (not same_site(base_url, url) or parts.hostname.startswith(("dashboard.", "app.", "portal.", "my."))
                or SKIP.search(unquote(parts.path)) or url.rstrip("/") == base_url.rstrip("/")
                or (base_url.startswith("https:") and parts.scheme != "https")):
            continue
        links.add(url)
    return sorted(links, key=link_priority), sorted(emails)
