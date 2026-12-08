"""Render an animated SVG card of Claude Code prompts per hour for a GitHub profile README.

Usage: python3 profile_card.py ~/.claude/history.jsonl claude-activity.svg [days]
"""
import json
import math
import re
import sys
from collections import Counter
from datetime import date, datetime, timedelta

RAMP = ["#14324a", "#185a7d", "#2a8fba", "#44bce3", "#3cf0b9", "#e6fff5"]
SITE = "piijt.github.io/claude-activity-map"
W, PAD, LEFT, TOP, CELL_H = 840, 24, 56, 100, 7


def hex_to_rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def ramp(t):
    t = min(1.0, max(0.0, t)) * (len(RAMP) - 1)
    i = min(int(t), len(RAMP) - 2)
    a, b = hex_to_rgb(RAMP[i]), hex_to_rgb(RAMP[i + 1])
    f = t - i
    return "#%02x%02x%02x" % tuple(round(x + (y - x) * f) for x, y in zip(a, b))


def read_prompts(path):
    times = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            try:
                entry = json.loads(line)
            except ValueError:
                continue
            text, ts = entry.get("display"), entry.get("timestamp")
            if not isinstance(text, str) or not isinstance(ts, (int, float)):
                continue
            if re.fullmatch(r"/[\w:-]+", text.strip()):
                continue
            times.append(datetime.fromtimestamp(ts / 1000))
    return times


def render(times, days, today):
    first = today - timedelta(days=days - 1)
    recent = [t for t in times if first <= t.date() <= today]
    cells = Counter((t.date(), t.hour) for t in recent)
    per_day = Counter(t.date() for t in recent)
    peak = Counter(t.hour for t in recent).most_common(1)
    top = max(cells.values(), default=1)

    grid_w = W - LEFT - PAD
    cw = grid_w / days
    height = TOP + 24 * CELL_H + 44

    def color(n):
        return ramp(math.log(n) / math.log(max(2, top)))

    columns = []
    for i in range(days):
        d = first + timedelta(days=i)
        rects = "".join(
            f'<rect x="{LEFT + i * cw:.2f}" y="{TOP + h * CELL_H}" width="{cw + 0.3:.2f}" height="{CELL_H + 0.3}" fill="{color(cells[(d, h)])}"/>'
            for h in range(24) if cells[(d, h)]
        )
        if rects:
            columns.append(f'<g class="c" style="animation-delay:{0.2 + 1.8 * i / days:.2f}s">{rects}</g>')

    months = []
    for i in range(days):
        d = first + timedelta(days=i)
        if d.day == 1:
            months.append(f'<text x="{LEFT + i * cw:.1f}" y="{TOP + 24 * CELL_H + 18}" class="m">{d.strftime("%b")}</text>')

    hours = "".join(
        f'<text x="{LEFT - 8}" y="{TOP + h * CELL_H + CELL_H / 2 + 3.5}" class="m" text-anchor="end">{h:02d}</text>'
        for h in (0, 6, 12, 18)
    )

    if recent:
        summary = f"{len(recent):,} prompts on {len(per_day):,} of the last {days} days"
        if peak:
            summary += f", busiest around {peak[0][0]:02d}:00"
    else:
        summary = f"No prompts in the last {days} days"

    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{height}" viewBox="0 0 {W} {height}" role="img" aria-label="When I talk to Claude: {summary}">
<style>
.t {{ font: 800 22px Unbounded, "Fira Sans", system-ui, -apple-system, "Segoe UI", sans-serif; fill: #ecedf3; letter-spacing: -0.02em; }}
.s {{ font: 400 13px "Fira Sans", system-ui, -apple-system, "Segoe UI", sans-serif; fill: #b4b7c6; }}
.m {{ font: 400 10px "Fira Code", ui-monospace, Menlo, monospace; fill: #7c8095; }}
.l {{ font: 400 12px "Fira Code", ui-monospace, Menlo, monospace; fill: #3cf0b9; }}
.c {{ opacity: 0; animation: in .6s ease-out forwards; }}
.sweep {{ animation: sweep 2.2s ease-in-out forwards; }}
@keyframes in {{ to {{ opacity: 1; }} }}
@keyframes sweep {{ from {{ transform: translateX(0); opacity: 1; }} 90% {{ opacity: 1; }} to {{ transform: translateX({grid_w:.0f}px); opacity: 0; }} }}
@media (prefers-reduced-motion: reduce) {{ .c {{ opacity: 1; animation: none; }} .sweep {{ display: none; }} }}
</style>
<defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#44bce3" stop-opacity="0"/><stop offset="1" stop-color="#e6fff5" stop-opacity=".55"/></linearGradient></defs>
<rect width="{W}" height="{height}" rx="22" fill="#0b0b10" stroke="#ffffff" stroke-opacity=".09"/>
<text x="{PAD}" y="46" class="t">When I talk to Claude</text>
<text x="{PAD}" y="70" class="s">{summary}</text>
<text x="{W - PAD}" y="46" class="l" text-anchor="end">{SITE}</text>
{hours}
{"".join(columns)}
<rect class="sweep" x="{LEFT - 40}" y="{TOP}" width="40" height="{24 * CELL_H}" fill="url(#g)"/>
{"".join(months)}
</svg>
'''


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    days = int(sys.argv[3]) if len(sys.argv) > 3 else 182
    svg = render(read_prompts(sys.argv[1]), days, date.today())
    with open(sys.argv[2], "w", encoding="utf-8") as f:
        f.write(svg)


if __name__ == "__main__":
    main()
