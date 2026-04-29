"""Standalone entry point for the bundled po-aibo binary.

Picks a free port, starts uvicorn in-process, and opens the default browser.

Usage:
  po-aibo                       # auto-pick port, open browser
  po-aibo --port 9000           # use a specific port (errors if busy)
  po-aibo --no-browser          # don't open browser
  po-aibo --host 0.0.0.0        # bind to all interfaces (LAN access)
"""
import argparse
import os
import socket
import threading
import time
import webbrowser

import uvicorn

from backend.main import app


def _is_free(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        try:
            s.bind((host, port))
            return True
        except OSError:
            return False


def _pick_port(host: str, preferred: int) -> int:
    if _is_free(host, preferred):
        return preferred
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind((host, 0))
        return s.getsockname()[1]


def _open_browser(url: str, delay: float = 1.0) -> None:
    def _target() -> None:
        time.sleep(delay)
        webbrowser.open(url)
    threading.Thread(target=_target, daemon=True).start()


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="po-aibo", description="Local PO file translation tool")
    parser.add_argument("--host", default=os.environ.get("PO_AIBO_HOST", "127.0.0.1"),
                        help="bind address (default: 127.0.0.1; use 0.0.0.0 for LAN)")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PO_AIBO_PORT", "0")) or None,
                        help="port to bind (default: 8000, falls back to a random free port)")
    parser.add_argument("--no-browser", action="store_true", help="do not open a browser window")
    parser.add_argument("--strict-port", action="store_true",
                        help="fail if --port is busy instead of falling back")
    return parser.parse_args()


def main() -> None:
    args = _parse_args()
    if args.port:
        if args.strict_port and not _is_free(args.host, args.port):
            raise SystemExit(f"Port {args.port} is busy on {args.host}")
        port = args.port if _is_free(args.host, args.port) else _pick_port(args.host, args.port)
    else:
        port = _pick_port(args.host, 8000)

    display_host = "127.0.0.1" if args.host == "0.0.0.0" else args.host
    url = f"http://{display_host}:{port}"
    print(f"po-aibo running at {url}")
    if not args.no_browser:
        _open_browser(url)
    uvicorn.run(app, host=args.host, port=port, log_level="info")


if __name__ == "__main__":
    main()
