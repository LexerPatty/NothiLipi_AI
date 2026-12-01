#!/usr/bin/env python3
"""
insta.py - Instagram downloader (posts, reels, IGTV, stories, highlights).

Usage:
    1. pip install -U yt-dlp instaloader
    2. Paste your link(s) in the __main__ block at the bottom.
    3. python insta.py

Notes:
    * Public posts / reels work without login.
    * Stories, highlights and private-account content need your login cookies:
      export them from your browser (extension "Get cookies.txt LOCALLY") to
      `cookies.txt` next to this file, or set COOKIES_FROM_BROWSER = "chrome".
    * Only download content you own or have permission to save. Respect
      Instagram's Terms of Use and the creators' copyright.
"""
from __future__ import annotations

import logging
import re
import shutil
import sys
import time
from dataclasses import dataclass
from enum import Enum
from pathlib import Path
from typing import Iterable, Optional
from urllib.parse import urlparse

# --------------------------------------------------------------------------- #
# Configuration
# --------------------------------------------------------------------------- #
BASE_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = BASE_DIR / "downloads"
COOKIES_FILE = BASE_DIR / "cookies.txt"   # Netscape format, optional
COOKIES_FROM_BROWSER: Optional[str] = None  # e.g. "chrome", "firefox", "edge"
MAX_RETRIES = 3
RETRY_DELAY_SEC = 4          # grows linearly: 4s, 8s, 12s ...
SOCKET_TIMEOUT_SEC = 30
SLEEP_BETWEEN_URLS_SEC = 2   # be polite, avoid rate limiting
LOG_FILE = BASE_DIR / "insta.log"

log = logging.getLogger("insta")


def setup_logging() -> None:
    if log.handlers:
        return
    log.setLevel(logging.INFO)
    fmt = logging.Formatter("%(asctime)s | %(levelname)-7s | %(message)s", "%H:%M:%S")
    console = logging.StreamHandler(sys.stdout)
    console.setFormatter(fmt)
    log.addHandler(console)
    try:
        fh = logging.FileHandler(LOG_FILE, encoding="utf-8")
        fh.setFormatter(fmt)
        log.addHandler(fh)
    except OSError:
        pass


# --------------------------------------------------------------------------- #
# URL parsing
# --------------------------------------------------------------------------- #
class Kind(str, Enum):
    POST = "post"
    REEL = "reel"
    TV = "tv"
    STORY = "story"
    HIGHLIGHT = "highlight"


@dataclass(frozen=True)
class Target:
    kind: Kind
    url: str                      # normalised URL
    shortcode: Optional[str] = None
    username: Optional[str] = None

    @property
    def needs_login(self) -> bool:
        return self.kind in (Kind.STORY, Kind.HIGHLIGHT)


class InvalidURL(ValueError):
    pass


_HOSTS = {"instagram.com", "www.instagram.com", "m.instagram.com", "instagr.am"}
_RE_MEDIA = re.compile(r"^/(?:[A-Za-z0-9._]+/)?(p|reel|reels|tv)/([A-Za-z0-9_-]+)/?")
_RE_STORY = re.compile(r"^/stories/([A-Za-z0-9._]+)/(\d+)/?")
_RE_STORY_ALL = re.compile(r"^/stories/([A-Za-z0-9._]+)/?$")
_RE_HIGHLIGHT = re.compile(r"^/stories/highlights/(\d+)/?")


def parse_url(raw: str) -> Target:
    raw = (raw or "").strip().strip("\"'")
    if not raw:
        raise InvalidURL("Empty URL.")
    if not raw.startswith(("http://", "https://")):
        raw = "https://" + raw
    parsed = urlparse(raw)
    host = (parsed.hostname or "").lower()
    if host not in _HOSTS:
        raise InvalidURL(f"Not an Instagram URL: {raw}")
    path = parsed.path or "/"

    if m := _RE_HIGHLIGHT.match(path):
        return Target(Kind.HIGHLIGHT, f"https://www.instagram.com/stories/highlights/{m.group(1)}/")
    if m := _RE_STORY.match(path):
        user, sid = m.groups()
        return Target(Kind.STORY, f"https://www.instagram.com/stories/{user}/{sid}/", username=user)
    if m := _RE_STORY_ALL.match(path):
        user = m.group(1)
        if user != "highlights":
            return Target(Kind.STORY, f"https://www.instagram.com/stories/{user}/", username=user)
    if m := _RE_MEDIA.match(path):
        typ, code = m.groups()
        kind = {"p": Kind.POST, "reel": Kind.REEL, "reels": Kind.REEL, "tv": Kind.TV}[typ]
        seg = "reel" if kind is Kind.REEL else typ
        return Target(kind, f"https://www.instagram.com/{seg}/{code}/", shortcode=code)
    raise InvalidURL(f"Unsupported Instagram URL (not a post/reel/story): {raw}")


# --------------------------------------------------------------------------- #
# Download backends
# --------------------------------------------------------------------------- #
class DownloadError(RuntimeError):
    pass


def _snapshot(folder: Path) -> dict[Path, float]:
    if not folder.exists():
        return {}
    return {p: p.stat().st_mtime for p in folder.rglob("*") if p.is_file()}


def _new_files(before: dict[Path, float], folder: Path) -> list[Path]:
    after = _snapshot(folder)
    return sorted(
        p for p, m in after.items()
        if p not in before and p.suffix not in {".part", ".ytdl", ".json", ".txt"}
    )


def _cookie_opts() -> dict:
    if COOKIES_FILE.is_file():
        return {"cookiefile": str(COOKIES_FILE)}
    if COOKIES_FROM_BROWSER:
        return {"cookiesfrombrowser": (COOKIES_FROM_BROWSER,)}
    return {}


def _has_login() -> bool:
    return bool(_cookie_opts())


def _download_ytdlp(target: Target, dest: Path) -> None:
    try:
        import yt_dlp
    except ImportError as e:
        raise DownloadError("yt-dlp missing. Run: pip install -U yt-dlp") from e

    has_ffmpeg = shutil.which("ffmpeg") is not None
    if not has_ffmpeg:
        log.warning("ffmpeg not found - downloading single-file (pre-merged) formats. "
                    "Install ffmpeg for best quality: https://ffmpeg.org/download.html")
    opts = {
        "outtmpl": str(dest / "%(uploader|unknown)s_%(id)s.%(ext)s"),
        # Without ffmpeg we can't merge separate video+audio streams.
        "format": "bv*+ba/b" if has_ffmpeg else "b[ext=mp4]/b",
        "merge_output_format": "mp4",
        "noplaylist": False,
        "retries": 3,
        "fragment_retries": 3,
        "socket_timeout": SOCKET_TIMEOUT_SEC,
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "restrictfilenames": True,
        "overwrites": False,
        "ignoreerrors": False,
        **_cookie_opts(),
    }
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            ydl.download([target.url])
    except yt_dlp.utils.DownloadError as e:
        raise DownloadError(_clean(str(e))) from e


def _download_instaloader(target: Target, dest: Path) -> None:
    """Fallback for image posts / carousels that yt-dlp can't handle."""
    if not target.shortcode:
        raise DownloadError("Instaloader fallback only supports posts/reels.")
    try:
        import instaloader
    except ImportError as e:
        raise DownloadError("instaloader missing. Run: pip install -U instaloader") from e

    loader = instaloader.Instaloader(
        dirname_pattern=str(dest),
        filename_pattern="{shortcode}",
        download_video_thumbnails=False,
        download_geotags=False,
        download_comments=False,
        save_metadata=False,
        compress_json=False,
        post_metadata_txt_pattern="",
        quiet=True,
        request_timeout=SOCKET_TIMEOUT_SEC,
        max_connection_attempts=2,
    )
    try:
        post = instaloader.Post.from_shortcode(loader.context, target.shortcode)
        loader.download_post(post, target=target.shortcode)
    except instaloader.exceptions.InstaloaderException as e:
        raise DownloadError(_clean(str(e))) from e


def _clean(msg: str) -> str:
    msg = re.sub(r"\x1b\[[0-9;]*m", "", msg)  # strip ANSI colours
    return msg.replace("ERROR:", "").strip()


_LOGIN_HINTS = ("login", "log in", "cookies", "rate-limit", "private", "not available")


def _is_login_issue(msg: str) -> bool:
    low = msg.lower()
    return any(h in low for h in _LOGIN_HINTS)


# --------------------------------------------------------------------------- #
# Public API
# --------------------------------------------------------------------------- #
def download(link: str, output_dir: Path | str = OUTPUT_DIR) -> list[Path]:
    """Download one Instagram link. Returns the list of saved files."""
    setup_logging()
    try:
        target = parse_url(link)
    except InvalidURL as e:
        log.error("%s", e)
        return []

    dest = Path(output_dir) / target.kind.value
    dest.mkdir(parents=True, exist_ok=True)
    log.info("Detected %s -> %s", target.kind.value, target.url)

    if target.needs_login and not _has_login():
        log.error(
            "Stories/highlights need login. Put cookies.txt next to insta.py "
            "or set COOKIES_FROM_BROWSER = 'chrome'."
        )
        return []

    before = _snapshot(dest)
    backends = [("yt-dlp", _download_ytdlp)]
    if target.shortcode and not _has_login():
        backends.append(("instaloader", _download_instaloader))

    last_error = ""
    for name, fn in backends:
        for attempt in range(1, MAX_RETRIES + 1):
            try:
                log.info("[%s] attempt %d/%d", name, attempt, MAX_RETRIES)
                fn(target, dest)
                files = _new_files(before, dest)
                if files:
                    for f in files:
                        log.info("Saved: %s (%.2f MB)", f, f.stat().st_size / 1_048_576)
                    return files
                last_error = "Backend finished but produced no files."
                break  # try next backend
            except DownloadError as e:
                last_error = str(e)
                log.warning("[%s] %s", name, last_error)
                if "ffmpeg" in last_error.lower() or (_is_login_issue(last_error) and attempt >= 2):
                    break  # retrying won't help
                if attempt < MAX_RETRIES:
                    time.sleep(RETRY_DELAY_SEC * attempt)
            except Exception as e:  # noqa: BLE001 - never crash the batch
                last_error = f"{type(e).__name__}: {e}"
                log.exception("[%s] unexpected error", name)
                break

    log.error("Failed: %s\nReason: %s", target.url, last_error)
    if _is_login_issue(last_error):
        log.error("Tip: the content may be private/age-restricted or rate-limited. "
                  "Add cookies.txt from a logged-in browser and retry.")
    return []


def download_many(links: Iterable[str], output_dir: Path | str = OUTPUT_DIR) -> dict[str, list[Path]]:
    results: dict[str, list[Path]] = {}
    for i, link in enumerate(links):
        if i:
            time.sleep(SLEEP_BETWEEN_URLS_SEC)
        results[link] = download(link, output_dir)
    ok = sum(bool(v) for v in results.values())
    log.info("Done: %d/%d succeeded. Files in %s", ok, len(results), Path(output_dir).resolve())
    return results


if __name__ == "__main__":
    # Paste one or more links between the r"" quotes, then run: python insta.py
    LINKS = [
        r"https://www.instagram.com/p/DT8VoErk5b4_OdYsWuIiIDZdOgUyku4fXHljnc0/?igsh=ZTB5MHdpd3hyc3Rm",
        # r"https://www.instagram.com/reel/XXXXXXXXXXX/",
        # r"https://www.instagram.com/p/XXXXXXXXXXX/",
        # r"https://www.instagram.com/stories/username/1234567890123456789/",
    ]
    links = [l for l in LINKS if l.strip()]
    setup_logging()
    if not links:
        log.error("Paste an Instagram link into LINKS in insta.py first.")
        sys.exit(1)
    download_many(links)