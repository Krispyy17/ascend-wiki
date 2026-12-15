# Ascend wiki

A static reference site for Ascend. Every page is drawn from `data/game.json`, which is exported straight from the game's configs, so the site never needs hand edits when numbers change.

## Updating

1. In Studio, run the contents of `export.luau` through the MCP `execute_luau` tool and save the returned JSON as `data/game.json`.
2. `python tools/build.py`: downloads any new icons, makes the enemy portraits (Studio renders in `img/enemies_local` win over drawn ones) and copies new run logs (below).
3. Commit and push. GitHub Pages serves the main branch root.

## Layout

| Path | What |
|---|---|
| `export.luau` | Studio exporter: requires every config fresh and serializes it |
| `data/game.json` | The export |
| `tools/build.py` | Icons, enemy portraits, then `tools/runs.py` |
| `tools/runs.py` | Copies the game's run logs into `data/runs.json` |
| `data/runs.json` | Every run copied so far (the Runs page) |
| `img/icons_local` | The game's icons, copied from `art/ascend_icons` (Roblox's thumbnail service only gives placeholders for them) |
| `img/enemies_local` | Enemy renders captured in Studio, used over the drawn portraits |
| `app.js` | Pages, filters and detail drawers |
| `style.css` | Look |

New content shows up by itself. A new page is one function in `app.js` plus an entry in `PAGES` and `RENDER`.

Preview locally with `python -m http.server` in this folder.

## Run logs

The game saves one entry per run in the data store `RunLogs` (RunLogService). `tools/runs.py` copies new ones into `data/runs.json` through Open Cloud, keeping the ones it already has.

It needs a read-only Open Cloud API key, kept outside this folder:

1. Creator Dashboard, Open Cloud, API Keys, Create API Key.
2. Access permissions: add the Data Stores API, pick the Ascend experience, and give it only `universe-datastores.objects:list` and `universe-datastores.objects:read`.
3. Save the key to `%USERPROFILE%\.ascend\runlogs.key` (or set `ASCEND_RUNLOGS_KEY`). Never put it in this folder or commit it.

Without a key, copy them through Studio: run `tools/export_runs.luau` with the MCP `execute_luau` tool in Edit, save what it returns to a file, then `python tools/runs.py --merge <file>`. Studio reads the data store itself, so no key is needed. Put the output of `python tools/runs.py --keys` in its `SKIP` list to fetch only new runs.

Runs played in Studio are kept but hidden behind the Studio filter on the page.
