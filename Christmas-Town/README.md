# Christmas Town — Labyrinth

Standalone Cloudflare Worker for [RelaxSweety/Torn-Scripts](https://github.com/RelaxSweety/Torn-Scripts/tree/main/Christmas-Town). Run all commands from Christmas-Town on main. The dedicated Worker reads the christmas-town-labyrinth D1 database. It has no TU dependencies, custom domains or routes.

[Viewer](https://christmas-town-map.tuserver.workers.dev/) · [Map JSON](https://christmas-town-map.tuserver.workers.dev/map.json) · [Revision](https://christmas-town-map.tuserver.workers.dev/revision)

**Preliminary map.** The viewer draws generic snowy paths, brick walls and rocks from the published classifications. Dark speckled cells are unknown. Blank areas are unmapped. The gold question mark marks a possible exit. Tap **Enter/Exit** to cycle through portals or **Fit map** for the whole maze. Tap a tile for coordinates and verification status. Use **Layers → Grid axis labels** for X along the top and Y along the left. Tick spacing adapts to zoom. **Tile coordinates**, walkability and uncertainty can be toggled separately. [Legacy SVG](https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/main/Christmas-Town/maze.svg) remains available separately. Its colors represent classifications only.

**Layers → Passageways → Find** cycles through purple arches on mapped corridors. These identify passageway tiles independently of recorded portal crossings. Green portal arrows shrink when zoomed out.

**Layers → Recently discovered** highlights automatic D1 discoveries from the last 24 hours. Cyan marks new cells and orange marks newly verified paths. A cell in both groups counts as new until its first sighting leaves the window. Repeat visits do not restart the clock. The viewer checks for expired highlights even when no uploads arrive.

## Route planner

Open **Route** and tap a start path and an end path. To change either point, select **A Start** or **B End** first. You can also enter a coordinate pair such as `343, 367` in either field and press **Go**. One pair centers that location. Two pairs frame the route. **Clear** removes both points. Close the planner with **Route** to keep the line visible.

The green line follows a shortest four-direction path. The step count includes a warning when the route uses preliminary cells. Disputed tiles, rocks, walls, possible exits, unmapped cells and unknown tiles cannot serve as shortcuts. Portal connections are never assumed. A refresh recalculates the route from the displayed map. A stale map warning also applies to its route.

Layer choices, endpoints and the last viewport are stored on this browser and origin. **Fit map** restores automatic framing. These preferences stay local and can be lost if site storage is cleared or disabled.

## Automatic Mapper 5.4.0

[Install or update the userscript](https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/main/Christmas-Town/userscripts/render-probe.user.js) in place. Keep one copy on the same Torn hostname. The original script name and update URL preserve the installation. Stop an active recording and export it before updating.

1. Inside the Labyrinth tap **Record**. Move normally. The recorder reads the loaded board, including aligned off-screen tiles. A coordinate and the board center must agree before a visit is accepted. The compact status shows position, sample count and upload state.
2. Tap **Stop recording** when finished. Already queued uploads continue. On the same device, **Record** starts fresh diagnostics and keeps accumulated observations. Recognized portal transfers while recording save the labyrinth-side coordinate. Start inside the maze and stop before exploring another map.
3. Tap **Export JSON** while stopped to download a private backup. It includes the accumulated local map, portal events, step evidence and recent diagnostics from this page. The diagnostic buffer rolls over at about four million characters. Export before reloading to keep those samples. The device key and outbox are excluded.

### Cloud uploads

Previously enabled devices reuse the existing IndexedDB key and queue. If uploads are disabled, the first Record on this page offers opt-in. Cancel for local recording. New devices display a 24-character public pairing code. The owner checks that code and runs `python3 src/d1.py approve CODE` or `python3 src/d1.py revoke CODE` to revoke approval. The client checks approval again after a minute and retries interrupted uploads. No Cloudflare credential goes in the userscript.

Only approved devices can submit evidence. Observations contain coordinates, anonymous fingerprints, dimensions and evidence labels. Portal events include a random ID and direction. Portal coordinates appear publicly. Raw recordings, graphics, chat, signing keys, URLs and credentials stay out of submissions. No bulk history upload runs on update. Browser storage belongs to the Torn origin and can be accessed by other scripts on it.

### Automatic D1 publication

The Worker recomputes discoveries on upload. The website checks for revisions every 30 seconds. D1 counts include private evidence and can increase before a new cell appears. Existing calibrated patterns are matched by ID and dimensions. Unknown images must be stable, repeated, uncropped, untransformed and supported by grid-aligned evidence. New learning uses evidence collected by v5.4.0 or later.

- A one-cell image observed before arrival and confirmed by a cardinal step can identify that path cell. Generalization needs at least three distinct such positions among six placements.
- A horizontal or vertical two-cell divider needs six distinct placements and at least four interior cells with path evidence on both sides.
- A one-cell obstacle needs five placements, three with repeated unsuccessful attempts adjacent to walked cells. Such inferences remain preliminary.
- For an unreviewed cell, an aligned step and a calibrated floor together take precedence over the extended edge of a multi-cell wall. A wall anchored at the cell, an obstacle or a contradictory label still blocks this exception.
- Repeated uploads of the same coordinate do not multiply votes. Withdrawn evidence, conflicting dimensions, incompatible overlaps and contrary movement can suppress a rule. Inferred cells never train other rules or override the reviewed baseline. Disconnected groups wait for a mapped edge. Other graphics stay unclassified until evidence supports them.

GitHub and maze.svg are reviewed snapshots. D1 stores raw observations privately and maintains the public additions and upgrades in automatic_map. The Worker rebuilds on upload and retries on the next map or revision read after interruption. A scheduled check every five minutes also catches pending changes when no viewer is open. It skips the rebuild if the baseline and observation generation are current. D1 triggers invalidate the derived tiles when observations change. Generation and baseline checks prevent concurrent updates from writing stale results. Run python3 src/d1.py init before deploying to an older database to add the automatic_map.layers cache column. When changing classification rules, invalidate the cache once with UPDATE automatic_map SET generation=generation+1 WHERE slot=1. Use /map.json for effective cells. The publication table and published_cells view describe the reviewed baseline. Check sha, terrainRevision, layerRevision and portals together to determine whether the map changed. The GitHub SHA alone identifies only the baseline.

### D1 operations and publication

Each refresh combines the reviewed publication and eligible D1 discoveries. A signed POST to /observations stores private evidence. Approved devices also publish distinct visible Enter/Exit coordinates on refresh. The terrain SHA stays unchanged when only portals change. /revision includes the merged portals array. Only the reviewed markers in GitHub are available from a fresh static backup. There is no public endpoint to browse submissions, register devices or edit published cells. Up to 80 records per request, 16 KiB and a five-minute clock tolerance apply. An empty signed batch checks approval. Unique row keys consolidate repeated submissions per device. The Worker limits uploads to 60 requests per minute per IP per location. The mapper checks the public reference on start, every minute during recording and on demand.

Use `python3 src/d1.py status` to compare the observation generation with the applied generation, the GitHub baseline with the live cell count, and new cells with upgrades. A pending rebuild hides the live counts until they can be confirmed. Run `python3 src/d1.py review` privately for new, conflicting or multi-cell anchors. The D1 views `review`, `published_cells` and `fingerprints` support more detailed inspection. Review flags are aids. An aligned visit supports walkability but does not prove a terrain classification. Do not publish raw evidence or automatically convert footprints into walls. Keep disagreements for review.

The initial schema is in src/schema.sql. The maintenance utility targets this one database, checks its name and reads CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN from the environment. Run `python3 src/d1.py init` for initial setup. Keep the database UUID in sync with wrangler.toml. Run the publication command below after approving a GitHub map change. The single publication row keeps the revision, timestamp and cells atomic. For rollback, revert the approved GitHub data and SVG together and publish the revert.

### Surveying the full loaded board

New recordings scan the loaded board automatically. The visible viewport still provides motion and diagnostic measurements. The separate board scan includes clipped and off-screen image placements, plus recognized whole-tile CSS backgrounds. Images still waiting to load, invisible templates and items outside the board grid are excluded. Board size alone is never evidence of a tile. No additional game requests are issued.

The mapper recognizes 22 size-specific patterns for paths, walls and obstacles. A matching terrain pattern can be included from one aligned sighting. Appearance and collision are tracked separately. The mapper expands only calibrated rectangles, using the top-left anchor, eastward columns and southward rows. During scroll animation three matching static anchor locations from the last aligned view are required for terrain-only collection. A visit still requires coordinate agreement. Diagnostic exports retain separate buffered images and normal visible items.

Run `python3 src/d1.py terrain` privately to expand uploaded anchors into candidate cells before review. Inspect any disagreement, including placement overrides and different sprite variants, against the original evidence. The command is read-only. Refer to the original observation review for unknown IDs. Neither new unknown sprites nor objects that might be transparent should be expanded automatically. Never connect gaps by interpolation.

## Updating the reviewed GitHub backup with ChatGPT

1. Fetch current main and read data/map.json. Align new evidence to at least one known world coordinate and check adjacent boundaries. East increments X, north increments Y. Leave unmapped coordinates absent. Exclude temporary players, trail dots, interface elements and collection notes.
2. Edit **data/map.json**. Add or reconcile observations by coordinate. Keep existing verified information when observations disagree. Mark the cell conflict, retain the current asset and classification, and append an entry to conflicts containing both observations. Resolve only with evidence. Update markers when supported.
3. Reuse assets by ID. For new art, commit cleared PNGs under **assets/tiles/**, document redistribution rights in its README and update the assets table in **data/map.json** in the same commit. Always change the manifest for replacements, including a new filename. Do not add guessed graphics.
4. Regenerate **maze.svg** if geometry, classifications or markers change. Review the diff, run tests, then commit the changed map files together on main. Never force push. If main advances, reconcile coordinates again before pushing.
5. After pushing the reviewed backup, run `python3 src/d1.py publish`. It verifies GitHub main against the local manifest, validates the map, replaces the D1 publication and checks the readback. Open /revision and check its sha matches the latest commit touching data/map.json. A later documentation or code commit can have a different SHA. Refresh / and compare /map.json. Use Fit for expanded bounds. No Worker redeploy for map updates. ChatGPT needs working GitHub write access for each update.

```sh
python src/map.py export > maze.next.svg && mv maze.next.svg maze.svg
npm test
git diff --stat
```

### Version 1 schema

The top-level object has version 1, a tiles array, assets dictionary, markers object and conflicts array. The fields and grid keys document tuple order and direction. initialGeometry identifies the original SVG commit. Each tile is an eight-element array.

| Index | Field | Values |
| --- | --- | --- |
| 0, 1 | x, y | Unique pair of safe integers, including negatives |
| 2 | terrain | corridor, wall, obstacle, unknown or possibleExit |
| 3 | asset | Base PNG ID or null if unavailable |
| 4 | orientation | Clockwise degrees 0, 90, 180 or 270 |
| 5 | walkable | true, false or null for unknown |
| 6 | overlays | Ordered pairs [asset ID, clockwise degrees], drawn from bottom to top |
| 7 | status | preliminary, uncertain, conflict or verified |

Assets map opaque IDs to simple PNG filenames. Use a base floor and transparent layers for walls, obstacles, arrows and decorations where appropriate. All graphics cover one world cell. Markers.start and markers.latest are [x,y] pairs. Markers.exits is a list of such pairs. Each conflict has an at pair and an observations array of two or more public, plain-language descriptions. All data is public.

### SVG interchange

The original source is maze.svg at 61b38dba6c30733743472bf082d9c1bf7d22fd76. The original 17-pixel rectangles have an 18-pixel pitch. Top left pixel (137,1180) corresponds to world (340,365). Export preserves that transform even as bounds grow. To incorporate a legacy SVG edit, run `python src/map.py import maze.svg > candidate.json` and compare the candidate by coordinate to data/map.json. Manually reconcile additions and conflicts following the steps above, then export and test. Keep candidate.json out of the commit. Review grid anchors if the SVG format changes. The interchange is lossy for graphics, verification and walkability. Never replace enriched JSON wholesale. SVG-only commits still update the legacy link. The interactive site reads JSON exclusively.

## Deployment

Use Node 24, Python 3 and Wrangler 4. For application changes only, set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN through the environment secret manager. Confirm the intended account, Workers Scripts read/edit permission, enabled workers.dev subdomain, and an unused christmas-town-map name before first deployment. If occupied, pick an unused dedicated name in wrangler.toml. Never overwrite another service. No account secrets belong in Git or public/. The public directory is the static site bundled by Wrangler. src/ contains the Worker and offline converter.

```sh
npm test
npx wrangler@4 deploy --dry-run
npx wrangler@4 deploy
```

The dedicated Worker is christmas-town-map. Confirm account and ownership before any application deployment. Routine map edits never require these commands. Test /, /map.json and /revision anonymously, including the cache headers on both dynamic responses. Check production with a second real map update and measure time from refresh to the new revision and visible assets. Verify on Torn PDA. To undo a map change, commit a restoration of the prior manifest, matching graphics and SVG together. Roll back application code only on this dedicated Worker.

The viewer checks D1 via /map.json. When the Worker read fails, a direct GitHub lookup can recover the reviewed public backup pinned to the latest commit touching data/map.json. The browser sends no credentials or referrer. It respects Worker HTTP 429 responses. When both sources fail, a saved copy or the bundled /snapshot.json is marked potentially outdated. Refreshes preserve the current view. The Worker limits public refreshes to 10 requests per minute per IP per location.

## QA record

- Run `npm test` for Worker, signed upload, review and map tests. They cover SVG agreement, schema and dispute handling, simulated expansion in all directions, pinned revisions, headers, concurrent reads, request limits and failures. PNG validation has no production files to check yet.
- Reviewed GitHub baseline of 2,956 unique cells, X 338–434 and Y 362–461. Enter/Exit (343,367), latest mapped position (375,451). The latest survey adds 99 paths and 129 walls. All 197 overlaps with classified cells agreed. Recorded steps verify 26 new paths and 30 existing cells, including (382,441) where a corridor and a vertical wall overlap. Keep this point walkable if the terrain review flags the same overlap again. The other overlapping tiles (378,437) and (401,431) remain disputed. Inferred terrain has unknown collision until supported by movement evidence.
- Check dimensions, crop, repeated placement, overlapping layers and conflicting evidence before registering a terrain pattern. Keep raw recordings and private reviews out of the publication.
- Run `node tests/browser.cjs` with Playwright and Chromium available (set CHROMIUM to change the executable). Desktop 1280×800 and touch emulation 390×844 passed mouse and touch navigation, pinch, independent overlays, Fit, zoom, reload, refresh preservation, synthetic pixel sharpness and stale warning checks with intercepted requests. For 60 synthetic zoom frames with one repeated test PNG, median/p95 frame intervals were 16.6/19.3 ms desktop and 16.7/18.2 ms emulated touch. Full-screen behavior, physical devices, Torn PDA and large production artwork remain unverified.
- Wrangler 4.176.0 dry run passed. The previous deployment used version `8d227238-5488-49ef-9e83-4a6428b72f2e` at 100% with workers.dev enabled. Public reachability and the ten-second target require testing from a network that permits the hostname.
- From an up-to-date main checkout, run the following checks before and immediately after publishing a map change. The first compares both endpoint responses against local Git and checks no-store. The second exercises the preliminary viewer on desktop and emulated mobile and reports refresh through rendering. Its initial assertions assume no base artwork. Update the browser fixtures if the default tiles change. These commands use eight dynamic requests, so allow for the per-minute limit between runs. Omit LIVE_SITE for local tests. Never send deployment credentials to the viewer.

```sh
export LIVE_SITE=https://christmas-town-map.tuserver.workers.dev
node --use-env-proxy --use-system-ca tests/live.js
node tests/browser.cjs
```

- The [official wiki](https://wiki.torn.com/wiki/Christmas_Town) and [Torn terms](https://www.torn.com/rules.php#tab=terms_of_use&part=how_you_may_use_material_on_our_site) did not establish a reusable tile library. Obtain authorized full-resolution assets and references before comparing colors, shapes, texture, placement, alignment, proportions and transitions. No original visual fidelity is claimed.

### Reading the retained v3 diagnostic report

- Each sample includes an additional `mapping` field showing acceptance or the reason it was held.
- The recorder searches for a visible board matching the observed 30,030 × 30,000 CSS pixel dimensions or a proportional equivalent and a clipping ancestor. It waits if detection fails. The viewport and the rendered board are scanned separately. Larger board dimensions alone cannot establish whether unseen terrain is loaded.
- `layout` describes the board offset, ancestor sizes, scrolling and clipping. `readout` is a numeric candidate from the strip immediately above the map. `layers` lists possible overlays, gradients and masks. Their functions are unverified. No player, terrain or walkability classifications are published.
- `movement.direction` estimates a single north-up camera step from the inverse board displacement. A downward board shift suggests north. An independent one-to-one comparison of repeated images scores stationary and four neighboring shifts. `supported` means at least three matches and a unique best score agreeing with the board. Numerical Y direction still needs calibration. Screen positions use the viewport origin, right and down positive.
- `mutations` counts DOM child additions and removals in the viewport subtree. `movement.visibleNodes` tracks retained, repositioned and reassigned image elements by session ID. Entering or leaving view alone does not prove DOM creation or removal.
- Outside active tracking the recorder checks for changes approximately every 90 ms, with periodic refreshes and a final scan on stop. Fast steps can merge. Hidden tabs, map replacement or a resized viewport can start a new series, so avoid comparing across series. Multi-cell jumps are not expanded into guessed steps.
- `items` records image positions, displayed and natural sizes, transforms, opacity, object fitting, DOM order, computed z-index and hit-test rank. `parent` indexes `containers` up to four levels deep. Hit tests can miss elements that ignore pointer events. Stacking contexts and transparency can affect visible order.
- `occurrences` counts image IDs. IDs are deterministic fingerprints of HTTP(S) origins and paths. Query strings and fragments are ignored, so query-only variants merge. Other schemes have null IDs. Treat IDs as pseudonyms. No raw URLs or page text are exported.
- `grid` reports common gaps and alignment within half a pixel of the most frequent offset modulo 30. The pitch is a hypothesis. Multiple-cell objects can overlap.
- `comparison.delta` requires at least three matching votes and a strict majority among loaded, uniquely matched image appearances. Repeated identical appearances are excluded from voting. `singleStep30` tests a horizontal or vertical 30 px displacement at 0.01 px precision. Null indicates insufficient agreement. `changes` records appearance counts and `labelDelta` compares single numeric label candidates. Neither establishes player movement or verified world coordinates.
- The probe checks clipping and common opaque covers, but complex masks and overlays can affect results. The visible diagnostic pass stops at 15,000 elements or 500 image records. Board images beyond that limit are handled in the separate board scan. It cannot distinguish WebGL from 2D or inspect frames. The diagnostic scanner never reads a game canvas or network traffic, sends reports or edits the published map. The local preview draws original tile designs on a mapper-owned canvas.

For signed upload integration, initialize a local database with `wrangler d1 execute christmas-town-labyrinth --local --file=src/schema.sql`, start `wrangler dev --local --port 8794` and run `WRANGLER=$(which wrangler) node tests/mapper-cloud.cjs`. The test only pairs a synthetic local device.

Run `node tests/route.cjs`, `node tests/mapper-board.cjs`, `node tests/probe.cjs`, `node tests/mapper-portals.cjs` and `node tests/mapper-learning.cjs` with Playwright and Chromium to test routing, preferences, adaptive capture, portal recording, privacy, JSON export and new floor learning. Keep private recordings out of Git.
