# Ascend wiki

A static reference site for Ascend. Every page is drawn from `data/game.json`, which is exported straight from the game's configs, so the site never needs hand edits when numbers change.

## Updating

1. In Studio, run the contents of `export.luau` through the MCP `execute_luau` tool and save the returned JSON as `data/game.json`.
2. `python tools/build.py`: downloads any new icons and redraws the enemy portraits.
3. Commit and push. GitHub Pages serves the main branch root.

## Layout

| Path | What |
|---|---|
| `export.luau` | Studio exporter: requires every config fresh and serializes it |
| `data/game.json` | The export |
| `tools/build.py` | Icons and enemy portraits |
| `img/icons_local` | Icons drawn locally that win over Roblox's copy |
| `app.js` | Pages, filters and detail drawers |
| `style.css` | Look |

New content shows up by itself. A new page is one function in `app.js` plus an entry in `PAGES` and `RENDER`.

Preview locally with `python -m http.server` in this folder.
