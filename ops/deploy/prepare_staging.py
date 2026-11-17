"""Prepare only the staging bundle: keep browsing on demand, stop idle polling."""
from pathlib import Path
import sys


def prepare(text: str) -> str:
    settings = {
        "ENABLE_LIVE_POLLING": '"false"',
        "ENABLE_TODAY_MATCHES_CRON": '"false"',
        "APP_ENV": '"staging"',
        "API_FOOTBALL_DAILY_BUDGET": '"500"',
        "CHAT_GLOBAL_DAILY_LIMIT": '"30"',
    }
    seen = dict.fromkeys(settings, 0)
    lines = []
    for line in text.splitlines(keepends=True):
        name = line.strip().split(":", 1)[0]
        if name in settings:
            seen[name] += 1
            line = f"{line[:len(line) - len(line.lstrip())]}{name}: {settings[name]}\n"
        lines.append(line)
    if any(count != 1 for count in seen.values()):
        raise ValueError(f"Expected exactly one staging setting per key: {seen}")
    return "".join(lines)


if __name__ == "__main__":
    target = Path(sys.argv[1])
    target.write_text(prepare(target.read_text(encoding="utf-8")), encoding="utf-8")
    print("Staging quota policy: polling=false APP_ENV=staging provider_budget=500 chat_budget=30")
