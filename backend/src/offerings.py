"""Read short descriptions from company product and project listings."""
import re
from urllib.parse import urljoin, urlsplit

from .discovery import same_site
from .network import source_url
from .schemas import ProductOrService

CATALOG = re.compile(r"\b(?:products?|projects?|services?|offerings?|portfolio|our work|what we build)\b", re.I)
SKIP = re.compile(r"\b(?:testimonials?|customers?|reviews?|news|blog|related|partners?|pricing|careers?|faq|stories)\b", re.I)
ACTION = re.compile(r"^(?:try|start|learn|discover|explore|read more|see all|view|contact|sign up|get started|book a)\b", re.I)


def _text(node):
    return " ".join(node.stripped_strings).strip() if node else ""


def _product_url(url, node):
    anchor = node if node.name == "a" else node.find("a", href=True)
    if not anchor or not anchor.get("href") or anchor["href"].startswith("#"):
        return None
    try:
        link = source_url(urljoin(url, anchor["href"]))
        if link.startswith("https://") and same_site(url, link) and link.rstrip("/") != url.rstrip("/"):
            return link
    except ValueError:
        pass
    return None


def _in_catalog(node, path):
    context = [path]
    for parent in [node, *node.find_parents(limit=6)]:
        if parent.name in ("main", "body", "html"):
            break
        context.extend([parent.get("id", ""), *parent.get("class", [])])
        if parent.name in ("section", "article"):
            context.append(_text(parent.find(["h1", "h2"])))
    context = " ".join(context).replace("_", " ")
    return CATALOG.search(context) and not SKIP.search(context)


def read_offerings(soup, url: str) -> list[ProductOrService]:
    path = urlsplit(url).path
    found = {}

    def add(name, description, node):
        name, description = " ".join(name.split()), " ".join(description.split())
        if not (1 < len(name) <= 85 and 5 <= len(description) <= 350):
            return
        if name.endswith((".", "?", "!")) or name.casefold() in {"note", "overview", "introduction", "learn more"}:
            return
        if name.casefold() == description.casefold() or ACTION.search(name) or len(description.split()) < 2:
            return
        if name.casefold() in {"products", "projects", "services", "our products", "our projects", "our services"}:
            return
        key = name.casefold()
        if key not in found or len(description) > len(found[key].description):
            found[key] = ProductOrService(name=name, description=description, source_url=url,
                                          product_url=_product_url(url, node))

    # Use local label/description pairs so decorative text in graphics isn't collected.
    for node in soup.select("[aria-labelledby][aria-describedby]"):
        if not _in_catalog(node, path):
            continue
        title = node.find(id=node["aria-labelledby"])
        detail = node.find(id=node["aria-describedby"])
        if title and detail:
            add(_text(title), _text(detail), node)

    for heading in soup.select("h2,h3,h4,[itemprop=name]"):
        if not _in_catalog(heading, path):
            continue
        for card in heading.find_parents(limit=3):
            if card.name in ("main", "body", "html") or len(card.select("h2,h3,h4")) > 1:
                break
            description = card.select_one("[itemprop=description],p")
            if description:
                add(_text(heading), _text(description), card)
                break

    # Tabs often carry a short subtitle even for products whose panels aren't rendered yet.
    for button in soup.select("button,[role=tab]"):
        labels = list(button.stripped_strings)
        if len(labels) == 2 and _in_catalog(button, path):
            add(*labels, button)
    return list(found.values())[:8]
