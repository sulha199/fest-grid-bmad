#!/usr/bin/env python3
"""Says whether a story file is within its size budget, and which sections take the room.

Every dev and review child reads the story file whole and then carries it on each request, so its size is paid many
times. Usage: python3 scripts/story-size-check.py <story file> [--max-kb 40]; exit 1 over the budget.
"""
import argparse
import pathlib
import re
import sys


def sections(text: str) -> list[tuple[str, int]]:
    out = []
    for part in re.split(r"(?m)^(?=## )", text):
        if part:
            title = part.split("\n", 1)[0].lstrip("# ").strip() if part.startswith("## ") else "(head)"
            out.append((title, len(part.encode("utf-8"))))
    return sorted(out, key=lambda s: -s[1])


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("story", type=pathlib.Path)
    parser.add_argument("--max-kb", type=int, default=40)
    args = parser.parse_args()
    text = args.story.read_text(encoding="utf-8")
    size = len(text.encode("utf-8"))
    ok = size <= args.max_kb * 1024
    print(f"story size: {size / 1024:.1f} KB of {args.max_kb} KB ({'OK' if ok else 'OVER'})")
    if not ok:
        for title, bytes_ in sections(text)[:6]:
            print(f"  {bytes_ / 1024:6.1f} KB  {title}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
