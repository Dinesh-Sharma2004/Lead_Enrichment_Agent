"""Validate crawler destinations and filter DNS answers at connection time."""
import ipaddress
import re
from urllib.parse import urlsplit

from aiohttp.resolver import ThreadedResolver

DOMAIN = re.compile(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", re.I)


def domain_name(value: str) -> str:
    if not isinstance(value, str):
        raise ValueError("Invalid domain format.")
    raw = value.strip()
    if not raw or "\\" in raw or any(ord(c) < 32 for c in raw):
        raise ValueError("Invalid domain format.")
    try:
        parsed = urlsplit(raw if "://" in raw else "https://" + raw)
        host = parsed.hostname or ""
        if (parsed.scheme not in ("http", "https") or parsed.username is not None
                or parsed.password is not None or parsed.port not in (None, 443 if parsed.scheme == "https" else 80)):
            raise ValueError
    except ValueError:
        raise ValueError("Invalid domain format.") from None
    if host in ("localhost", "instance-data") or host.endswith((".localhost", ".internal", ".local")):
        raise ValueError("This domain is not permitted.")
    if len(host) > 253 or not DOMAIN.fullmatch(host):
        try:
            address = ipaddress.ip_address(host)
        except ValueError:
            raise ValueError("Invalid domain format. Enter a company website.") from None
        if not address.is_global:
            raise ValueError("IP destination is in a reserved/private range.")
        raise ValueError("IP addresses are not permitted.")
    return host


def public_url(url: str) -> str:
    domain_name(url)
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or parts.port not in (None, 443 if parts.scheme == "https" else 80):
        raise ValueError("Unsupported website address.")
    return parts._replace(fragment="").geturl()


def source_url(url: str) -> str:
    return urlsplit(public_url(url))._replace(query="").geturl()


class PublicResolver(ThreadedResolver):
    async def resolve(self, *args, **kwargs):
        records = await super().resolve(*args, **kwargs)
        for record in records:
            address = ipaddress.ip_address(record["host"])
            if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
                address = address.ipv4_mapped
            if not address.is_global or address.is_multicast or address.is_reserved:
                raise OSError("Nonpublic website address.")
        return records
