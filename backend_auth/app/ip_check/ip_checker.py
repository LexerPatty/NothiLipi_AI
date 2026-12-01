#!/usr/bin/env python3
"""
What Is My IP - returns your public IPv4 / IPv6 details.
Uses only the Python standard library (no pip install needed).
Can be run directly (python ip_checker.py) or imported (see main.py).
"""
import json
import urllib.request
import urllib.error

TIMEOUT = 8
IPV4_URL = "https://api.ipify.org?format=json"      # returns IPv4 only
IPV6_URL = "https://api6.ipify.org?format=json"     # returns IPv6 only (fails if no IPv6)
GEO_URL = "https://ipwho.is/{ip}"                   # free HTTPS geolocation API


def fetch_json(url):
    """GET a URL and return parsed JSON, or None on any failure."""
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "ip-checker/1.0"})
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, ValueError, OSError):
        return None


def get_public_ip(url):
    data = fetch_json(url)
    return data.get("ip") if data else None


def get_ip_details(ip):
    """Look up location / ISP / ASN details for an IP address."""
    if not ip:
        return None
    data = fetch_json(GEO_URL.format(ip=ip))
    if not data or not data.get("success", False):
        return {"ip": ip, "error": "Could not fetch details for this IP"}
    conn = data.get("connection", {}) or {}
    tz = data.get("timezone", {}) or {}
    return {
        "ip": ip,
        "city": data.get("city"),
        "state_region": data.get("region"),
        "country": data.get("country"),
        "postal_code": data.get("postal"),
        "time_zone": tz.get("utc"),            # e.g. "+05:30"
        "time_zone_id": tz.get("id"),          # e.g. "Asia/Kolkata"
        "isp": conn.get("isp"),
        "asn": conn.get("asn"),
        "latitude": data.get("latitude"),
        "longitude": data.get("longitude"),
    }


def get_ip_info():
    """Collect IPv4/IPv6 and their details; returns a dict."""
    ipv4 = get_public_ip(IPV4_URL)
    ipv6 = get_public_ip(IPV6_URL)
    return {
        "ipv4": ipv4,
        "ipv6": ipv6,
        "ipv4_details": get_ip_details(ipv4),
        "ipv6_details": get_ip_details(ipv6),
    }


def main():
    print(json.dumps(get_ip_info(), indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()