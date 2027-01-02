#!/usr/bin/env python3
"""Keeps the mandatory rule files short: every story child loads them, so each byte is paid on every request.

Fails when backend-database.md or frontend-ui.md passes its size or line limit, or when a rule ID of one has no
entry in project-rules/detail/. Run from anywhere: python3 scripts/project-rules-check.py
"""
import pathlib
import re
import sys

RULES = pathlib.Path(__file__).resolve().parent.parent / "_bmad-output" / "project-rules"
MAX_BYTES = 20_000
MAX_LINE = 1_100
FILES = {"backend-database.md": "BD", "frontend-ui.md": "FE"}


def main() -> int:
    problems = []
    for name, prefix in FILES.items():
        text = (RULES / name).read_text(encoding="utf-8")
        size = len(text.encode("utf-8"))
        if size > MAX_BYTES:
            problems.append(f"{name}: {size} bytes, limit {MAX_BYTES}. Move text to detail/{name}.")
        for number, line in enumerate(text.splitlines(), 1):
            if len(line) > MAX_LINE:
                problems.append(f"{name}:{number}: line of {len(line)} characters, limit {MAX_LINE}. Move text to detail/{name}.")
        detail = (RULES / "detail" / name).read_text(encoding="utf-8")
        entries = set(re.findall(rf"(?m)^- \[({prefix}-[0-9.]+)\]", detail))
        for rule in sorted(set(re.findall(rf"\[({prefix}-[0-9.]+)\]", text)) - entries):
            problems.append(f"{name}: [{rule}] has no entry in detail/{name}.")
    for problem in problems:
        print(problem)
    print(f"project rules: {len(problems)} problem(s)" if problems else "project rules: OK")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
