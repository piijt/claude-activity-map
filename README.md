# claude-activity-map

A heatmap of when you talk to Claude. Drop in your history and see every message you've sent, hour by hour, with your git commits next to it if you want.

You can flip between an hour-by-hour view and a GitHub-style calendar, and download an image of it to share.

Everything happens in your browser. Nothing gets uploaded anywhere.

## Getting your data

- **Claude Code:** `~/.claude/history.jsonl` (on Windows `%USERPROFILE%\.claude\history.jsonl`)
- **claude.ai:** Settings → Privacy → Export data, then drop the zip you get by email
- **Git commits:** run `sh collect-commits.sh ~/code` and drop the `commits.csv` it writes

## Running it

It's just static files, so any web server works:

```sh
python3 -m http.server
```

Add `?sample` to the URL to try it with made-up data.

## On your GitHub profile

```sh
python3 tools/profile_card.py ~/.claude/history.jsonl claude-activity.svg
```

That writes an animated card of the last six months for your profile README. Run it on a schedule to keep it fresh.
