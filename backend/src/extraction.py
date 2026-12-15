from bs4 import BeautifulSoup

BLOCKED_MARKERS = [
    "access denied",
    "attention required",
    "captcha",
    "verify you are human",
    "just a moment...",
    "pardon our interruption"
]

def clean_html(html: str) -> str:
    """
    Cleans raw HTML by removing scripts, styles, SVGs, navigation boilerplate,
    link-dense navigation/menu blocks, and returning clean text.
    """
    if not html:
        return ""

    return _clean_soup(BeautifulSoup(html, "html.parser"))


def _clean_soup(soup: BeautifulSoup) -> str:
    # Remove unwanted tags
    for tag in soup(["script", "style", "svg", "nav", "footer", "header", "aside", "noscript", "iframe", "meta", "link"]):
        tag.decompose()

    # Link-density heuristic: decompose <div> and <ul> blocks where link text / total text > 0.7
    for block in list(soup.find_all(["div", "ul"])):
        if block.parent is None:
            continue
        block_text = block.get_text(strip=True)
        if not block_text:
            continue
        anchor_text = "".join(a.get_text(strip=True) for a in block.find_all("a"))
        if len(anchor_text) / len(block_text) > 0.7:
            block.decompose()

    # Get text
    text = soup.get_text(separator="\n")

    # Clean up whitespace and empty lines
    text = "\n".join(l for l in (ln.strip() for ln in text.splitlines()) if l)
    return text


def inspect_page(html: str) -> tuple[str, bool]:
    """Read the title and clean the body once for blocking checks and extraction."""
    if not html:
        return "", False
    soup = BeautifulSoup(html, "html.parser")
    title = soup.title.string.strip().lower() if soup.title and soup.title.string else ""
    text = _clean_soup(soup)
    short_body = text.lower() if len(text) < 200 else ""
    blocked = any(marker in title or marker in short_body for marker in BLOCKED_MARKERS)
    return text, blocked


def is_blocked_page(html: str) -> bool:
    return inspect_page(html)[1]
