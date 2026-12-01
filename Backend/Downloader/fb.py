"""
Facebook video downloader (yt-dlp based).

Usage:
    1. pip install -U yt-dlp
    2. (recommended) install ffmpeg so separate video+audio streams can be merged
    3. Paste your link(s) in the main block at the bottom, then run:  python fb.py

Only download videos you own or have permission to download, and respect
Facebook's Terms of Service and the content creator's copyright.
"""

from __future__ import annotations

import logging
import re
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Iterable, Optional
from urllib.parse import urlparse

try:
    import yt_dlp
    from yt_dlp.utils import DownloadError
except ImportError:  # pragma: no cover
    sys.exit("yt-dlp is not installed. Run:  pip install -U yt-dlp")


# --------------------------------------------------------------------------- #
# Configuration
# --------------------------------------------------------------------------- #
@dataclass(frozen=True)
class Config:
    output_dir: Path = Path("downloads")
    # Filename template: title + id keeps names unique and traceable
    filename_template: str = "%(title).120B [%(id)s].%(ext)s"
    retries: int = 5
    fragment_retries: int = 5
    socket_timeout: int = 30
    # Optional: path to a Netscape-format cookies.txt for private/login-only videos
    cookies_file: Optional[Path] = None
    # Optional: "http://user:pass@host:port"
    proxy: Optional[str] = None
    # If True, extract audio only (mp3). Requires ffmpeg.
    audio_only: bool = False


ALLOWED_HOSTS = (
    "facebook.com",
    "fb.watch",
    "fb.com",
    "m.facebook.com",
    "web.facebook.com",
    "mbasic.facebook.com",
)

log = logging.getLogger("fb_downloader")


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #
class DownloaderError(Exception):
    """Raised for user-facing download problems."""


def setup_logging(level: int = logging.INFO) -> None:
    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)-7s | %(message)s",
        datefmt="%H:%M:%S",
    )


def validate_url(url: str) -> str:
    """Strip whitespace and make sure the URL looks like a Facebook link."""
    url = (url or "").strip().strip("\"'")
    if not url:
        raise DownloaderError("Empty URL.")
    if not re.match(r"^https?://", url, re.IGNORECASE):
        url = "https://" + url
    host = (urlparse(url).hostname or "").lower()
    if not any(host == h or host.endswith("." + h) for h in ALLOWED_HOSTS):
        raise DownloaderError(f"Not a Facebook URL: {url}")
    return url


def format_bytes(num: Optional[float]) -> str:
    if not num:
        return "?"
    for unit in ("B", "KB", "MB", "GB"):
        if num < 1024:
            return f"{num:.1f}{unit}"
        num /= 1024
    return f"{num:.1f}TB"


def make_progress_hook() -> Callable[[dict], None]:
    last_pct = {"v": -1}

    def hook(d: dict) -> None:
        status = d.get("status")
        if status == "downloading":
            total = d.get("total_bytes") or d.get("total_bytes_estimate")
            done = d.get("downloaded_bytes", 0)
            if total:
                pct = int(done * 100 / total)
                if pct != last_pct["v"]:
                    last_pct["v"] = pct
                    print(
                        f"\r  {pct:3d}%  {format_bytes(done)} / {format_bytes(total)}"
                        f"  {format_bytes(d.get('speed'))}/s",
                        end="",
                        flush=True,
                    )
        elif status == "finished":
            print("\r  100%  download complete, finalizing...        ")

    return hook


# --------------------------------------------------------------------------- #
# Downloader
# --------------------------------------------------------------------------- #
class FacebookDownloader:
    def __init__(self, config: Config = Config()) -> None:
        self.config = config
        self.config.output_dir.mkdir(parents=True, exist_ok=True)
        self.has_ffmpeg = shutil.which("ffmpeg") is not None
        if not self.has_ffmpeg:
            log.warning(
                "ffmpeg not found. Falling back to single-file formats "
                "(quality may be lower). Install ffmpeg for best quality."
            )
        if self.config.audio_only and not self.has_ffmpeg:
            raise DownloaderError("audio_only=True requires ffmpeg.")

    def _build_options(self) -> dict:
        c = self.config
        if c.audio_only:
            fmt = "bestaudio/best"
        elif self.has_ffmpeg:
            fmt = "bestvideo*+bestaudio/best"
        else:
            fmt = "best[ext=mp4]/best"

        opts: dict = {
            "format": fmt,
            "outtmpl": str(c.output_dir / c.filename_template),
            "retries": c.retries,
            "fragment_retries": c.fragment_retries,
            "socket_timeout": c.socket_timeout,
            "noplaylist": True,
            "restrictfilenames": False,
            "windowsfilenames": True,
            "quiet": True,
            "no_warnings": True,
            "noprogress": True,
            "progress_hooks": [make_progress_hook()],
            "overwrites": False,
        }
        if self.has_ffmpeg and not c.audio_only:
            opts["merge_output_format"] = "mp4"
        if c.audio_only:
            opts["postprocessors"] = [
                {
                    "key": "FFmpegExtractAudio",
                    "preferredcodec": "mp3",
                    "preferredquality": "192",
                }
            ]
        if c.cookies_file:
            if not c.cookies_file.is_file():
                raise DownloaderError(f"Cookies file not found: {c.cookies_file}")
            opts["cookiefile"] = str(c.cookies_file)
        if c.proxy:
            opts["proxy"] = c.proxy
        return opts

    def download(self, url: str) -> Path:
        """Download one video. Returns the final file path."""
        url = validate_url(url)
        log.info("Fetching: %s", url)

        try:
            with yt_dlp.YoutubeDL(self._build_options()) as ydl:
                info = ydl.extract_info(url, download=True)
                if info is None:
                    raise DownloaderError("No video information returned.")
                # Facebook posts can wrap videos in a playlist-like container
                if info.get("entries"):
                    entries = [e for e in info["entries"] if e]
                    if not entries:
                        raise DownloaderError("No downloadable video found at this link.")
                    info = entries[0]

                requested = info.get("requested_downloads") or []
                if requested and requested[0].get("filepath"):
                    path = Path(requested[0]["filepath"])
                else:
                    path = Path(ydl.prepare_filename(info))

        except DownloadError as exc:
            raise DownloaderError(self._explain(str(exc))) from exc

        log.info("Saved: %s", path.resolve())
        return path

    @staticmethod
    def _explain(message: str) -> str:
        """Turn raw yt-dlp errors into helpful hints."""
        m = message.lower()
        if "login" in m or "log in" in m or "cookies" in m or "private" in m:
            return (
                "This video is private or requires login. Export your browser "
                "cookies to a cookies.txt file and set Config(cookies_file=Path('cookies.txt')). "
                f"\nDetails: {message}"
            )
        if "unsupported url" in m:
            return f"Unsupported or non-video Facebook URL.\nDetails: {message}"
        if "video unavailable" in m or "not available" in m or "removed" in m:
            return f"Video is unavailable (deleted or region-restricted).\nDetails: {message}"
        if "429" in m or "too many requests" in m:
            return f"Rate limited by Facebook. Wait a while and retry.\nDetails: {message}"
        return message

    def download_many(self, urls: Iterable[str]) -> dict[str, Optional[Path]]:
        results: dict[str, Optional[Path]] = {}
        for url in urls:
            url = (url or "").strip()
            if not url:
                continue
            try:
                results[url] = self.download(url)
            except DownloaderError as exc:
                log.error("Failed: %s\n  %s", url, exc)
                results[url] = None
            except KeyboardInterrupt:
                log.warning("Interrupted by user.")
                break
            except Exception:  # noqa: BLE001 - last-resort guard per-URL
                log.exception("Unexpected error for %s", url)
                results[url] = None
        return results


# --------------------------------------------------------------------------- #
# Entry point
# --------------------------------------------------------------------------- #
def main(urls: list[str]) -> int:
    setup_logging()
    urls = [u for u in (x.strip() for x in urls) if u]
    if not urls:
        log.error("No link provided. Paste your link inside the r\"\"\" \"\"\" block below.")
        return 1

    downloader = FacebookDownloader(Config())
    results = downloader.download_many(urls)

    ok = sum(1 for p in results.values() if p)
    log.info("Done: %d succeeded, %d failed.", ok, len(results) - ok)
    return 0 if ok == len(results) else 2


if __name__ == "__main__":
    # Paste one link per line between the triple quotes.
    LINKS = r"""
https://www.facebook.com/share/r/1CRFt4e6NS/
"""
    sys.exit(main(LINKS.splitlines()))