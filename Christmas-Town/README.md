# Christmas Town — Labyrinth

Standalone Cloudflare Worker for [RelaxSweety/Torn-Scripts](https://github.com/RelaxSweety/Torn-Scripts/tree/main/Christmas-Town). Run all commands from Christmas-Town on main. The dedicated Worker reads the christmas-town-labyrinth D1 database. It has no TU dependencies, custom domains or routes.

[Viewer](https://christmas-town-map.tuserver.workers.dev/) · [Map JSON](https://christmas-town-map.tuserver.workers.dev/map.json) · [Revision](https://christmas-town-map.tuserver.workers.dev/revision)

**Preliminary map.** The viewer draws generic snowy paths, brick walls and rocks from the published classifications. Dark speckled cells are unknown. Blank areas are unmapped. The gold question mark marks a possible exit. Tap **Enter/Exit** to cycle through portals or **Fit map** for the whole maze. Tap a tile for coordinates and verification status. Use **Layers → Grid axis labels** for X along the top and Y along the left. Tick spacing adapts to zoom. **Tile coordinates**, walkability and uncertainty can be toggled separately. [Legacy SVG](https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/main/Christmas-Town/maze.svg) remains available separately. Its colors represent classifications only.

**Layers → Passageways → Find** cycles through purple arches on mapped corridors. These identify passageway tiles independently of recorded portal crossings. Green portal arrows shrink when zoomed out.

**Layers → Recently discovered** highlights automatic D1 discoveries from the last 24 hours. Cyan marks new cells and orange marks newly verified paths. A cell in both groups counts as new until its first sighting leaves the window. Repeat visits do not restart the clock. The viewer checks for expired highlights even when no uploads arrive.

## Automatic Mapper v5.3.1 · connect a device

[Install or update the userscript](https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/main/Christmas-Town/userscripts/render-probe.user.js). Keep one enabled copy. Existing v4 browser observations, diagnostic recording and JSON exports remain available.

1. In the Labyrinth, open **Mapper → Cloud sync → Enable uploads** on the device you use for Torn. The 24-character public code identifies this browser and Torn hostname. Copy the code and give it to the map owner. Never send a password, private key or Torn credential.
2. The owner checks the code with the contributor and runs `python3 src/d1.py approve CODE` in the configured project environment. Use `python3 src/d1.py revoke CODE` to stop further submissions. Only approve trusted devices. These actions require Cloudflare D1 edit access. No credential belongs in a userscript.
3. Tap **Sync now** or wait up to a minute for approval detection. Once connected, start recording and explore. New aligned visits, steps and eligible object anchors queue during play. Queued data is retained across reloads. Keep the page open until the queue drains or reopen it later. Network retries back off up to two minutes. Pause stops future uploads and retains pending records. An in-flight upload may finish.
4. **Include existing local map** previews eligible visits and object records. Tap **Upload selected history** to queue them. **Sync now** checks the queue and reads the device’s total stored records from D1. An empty queue alone does not establish that any records were uploaded. To include older recordings, import them locally first. Recording diagnostics, raw graphics, URLs, full movement samples, tentative coordinate-only reads and game credentials are excluded. Portal rows carry coordinates, a random event ID and direction. Other rows carry a position, fingerprint ID, dimensions and classification. Unknown graphics need repeat evidence. Flagged moving or temporary items are skipped. Earlier observations remain in the review history when labels change.
5. The device key is non-exportable and stored in IndexedDB on the Torn origin. Other scripts on that origin may access storage or invoke signing. Clearing site data loses the queue and requires pairing again. Erasing local observations clears pending rows on this browser but cannot remove submitted evidence. Back up diagnostics separately.

### Recording portals

Before entering, choose **Mapper → Enter/Exit portals → Record from outside**. If already inside, choose **Start recording**. Keep the board and coordinates visible. The mapper watches for named Labyrinth entry/exit and use-portal buttons, including confirmations. On transfer it saves the aligned arrival inside or the last aligned departure inside. Outside terrain recording pauses until re-entry. A normal recording start or unexplained jump does not create a marker.

For an unrecognised prompt, choose **Arm entry** or **Arm exit** immediately before using the portal. Transfer within 15 seconds. If still outside in the recorder after entering, choose **Mark entry here** on the landing tile. Confirm the recorded crossing count before moving on. Detection depends on the game exposing the control and a coordinate change in the running page. A full reload can interrupt recording.

Every crossing has its own ID in the map export. Sync publishes coordinates only. Retries reuse IDs. The private portal_events table stores direction and receipt time. Set visible=0 on erroneous events to withdraw the point if no other visible event or static marker supports it. Run python3 src/d1.py init before updating an older database.

### Torn PDA troubleshooting

Update in place to v5.3.1 or later. The original v5.0.0 PDA call reversed headers and body. The fix preserves the device key and pending records on the same Torn hostname. Stop and save any unsaved diagnostics before reloading. Tap **Sync now** and wait for confirmation. If interrupted, report the stage or HTTP status shown. An absent coordinate bar prevents aligned visits even when uploads work. Scroll the game page until both the bar and maze are visible.

### Automatic D1 publication

Start recording only in the Labyrinth. With Cloud sync enabled, approved uploads update the live map without a GitHub commit or a Worker redeploy. The visible viewer checks /revision every 30 seconds. **Cloud sync** shows D1 receipt and the live map separately. After a batch drains, Mapper checks the published map within about 2–20 seconds, grouping rapid uploads. New observations can increase the verified count without changing the total number of cells. The short code beside the count identifies the automatic terrain revision. A live D1 map stays cached when the Worker is unavailable. Refresh requests the current map immediately. After updating the website, reload an already open tab once to load this behavior.

The Worker checks the dimensions and classification of each calibrated pattern in src/terrain.json. Tests keep the userscript rules in sync. Only edge-connected new cells are included. Recognized paths, walls and rocks are preliminary. A recorded step on matching path terrain verifies walkability. Unknown graphics, visits alone and isolated groups cannot create tiles. Reviewed conflicts and verified cells are protected. Conflicting path and wall evidence withholds the automatic cell until review. A new automatic cell may disappear if a later observation contradicts it.

GitHub and maze.svg are reviewed snapshots. D1 stores raw observations privately and maintains the public additions and upgrades in automatic_map. The Worker rebuilds on upload and retries on the next map or revision read after interruption. A scheduled check every five minutes also catches pending changes when no viewer is open. It skips the rebuild if the baseline and observation generation are current. D1 triggers invalidate the derived tiles when observations change. Generation and baseline checks prevent concurrent updates from writing stale results. Run python3 src/d1.py init before deploying to an older database to add the automatic_map.layers cache column. When changing classification rules, invalidate the cache once with UPDATE automatic_map SET generation=generation+1 WHERE slot=1. Use /map.json for effective cells. The publication table and published_cells view describe the reviewed baseline. Check sha, terrainRevision, layerRevision and portals together to determine whether the map changed. The GitHub SHA alone identifies only the baseline.

### D1 operations and publication

Each refresh combines the reviewed publication and eligible D1 discoveries. A signed POST to /observations stores private evidence. Approved devices also publish distinct visible Enter/Exit coordinates on refresh. The terrain SHA stays unchanged when only portals change. /revision includes the merged portals array. Only the reviewed markers in GitHub are available from a fresh static backup. There is no public endpoint to browse submissions, register devices or edit published cells. Up to 80 records per request, 16 KiB and a five-minute clock tolerance apply. An empty signed batch checks approval. Unique row keys consolidate repeated submissions per device. The Worker limits uploads to 60 requests per minute per IP per location. The mapper checks the public reference on start, every minute during recording and on demand.

Use `python3 src/d1.py status` to compare the observation generation with the applied generation, the GitHub baseline with the live cell count, and new cells with upgrades. A pending rebuild hides the live counts until they can be confirmed. Run `python3 src/d1.py review` privately for new, conflicting or multi-cell anchors. The D1 views `review`, `published_cells` and `fingerprints` support more detailed inspection. Review flags are aids. An aligned visit supports walkability but does not prove a terrain classification. Do not publish raw evidence or automatically convert footprints into walls. Keep disagreements for review.

The initial schema is in src/schema.sql. The maintenance utility targets this one database, checks its name and reads CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN from the environment. Run `python3 src/d1.py init` for initial setup. Keep the database UUID in sync with wrangler.toml. Run the publication command below after approving a GitHub map change. The single publication row keeps the revision, timestamp and cells atomic. For rollback, revert the approved GitHub data and SVG together and publish the revert.

### Surveying the full loaded board

After updating, use **Include existing local map** once to submit older terrain with the expanded classifications. New recordings scan the loaded board automatically. The visible viewport still provides motion and diagnostic measurements. The separate board scan includes clipped and off-screen image placements, plus recognized whole-tile CSS backgrounds. Images still waiting to load, invisible templates and items outside the board grid are excluded. Board size alone is never evidence of a tile. No additional game requests are issued.

The mapper recognizes 17 size-specific patterns for paths, walls and obstacles. A matching terrain pattern can be included from one aligned sighting. Appearance and collision are tracked separately. The mapper expands only calibrated rectangles, using the top-left anchor, eastward columns and southward rows. During scroll animation three matching static anchor locations from the last aligned view are required for terrain-only collection. A visit still requires coordinate agreement. Diagnostic exports retain separate buffered images and normal visible items.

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

**Layers → Passageways → Find** cycles through purple arches on mapped corridors. These identify passageway tiles independently of recorded portal crossings. Green portal arrows shrink when zoomed out.

**Layers → Recently discovered** highlights automatic D1 discoveries from the last 24 hours. Cyan marks new cells and orange marks newly verified paths. A cell in both groups counts as new until its first sighting leaves the window. Repeat visits do not restart the clock. The viewer checks for expired highlights even when no uploads arrive.

## Automatic Mapper v5.3.1

[Install Automatic Mapper v5.3.1](https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/main/Christmas-Town/userscripts/render-probe.user.js) or import it into Torn PDA. The original script name, namespace and update URLs remain in the metadata so existing installations can update in place. If the script manager prompts, approve the new HTTP grants for api.github.com, raw.githubusercontent.com and christmas-town-map.tuserver.workers.dev. Only these public hosts are needed. No API key is required. Check current Torn rules before use. The script activates on Torn URLs containing christmasTown, christmas_town or christmas-town.

1. Enter **the Labyrinth** and keep the coordinate bar and board visible. The script recognizes Christmas Town board geometry but cannot distinguish different towns with the same layout. Use the portal controls above for transfers and stop before visiting unrelated maps.
2. Choose **Mapper → Start recording** and explore manually. The minimized indicator shows synchronized coordinates, previous coverage and diagnostic sample count. **Syncing** means the label or board is still settling. **Local** means the published reference has yet to be confirmed. Tap the indicator to inspect the last aligned position.
3. Expand **Coverage map** to see the current north-up grid. Published includes preliminary cells. Unverified counts every coordinate without verified published terrain. Prior local includes earlier visits in this session. New counts newly observed local coordinates absent from the available reference. Unseen means no record in either available source. A review flag indicates a published dispute or a recorded position on a published blocked tile. This comparison never overwrites either record.
4. After stopping, use **Export everything** to save one private JSON file before resetting. **View combined JSON** is the copyable fallback. **Export map** still saves all local observations. **View map JSON** provides a copyable fallback. **Stop recording** enables the separate diagnostic **Save JSON** and **View JSON** buttons. Reset recording clears only the diagnostic session. Select **Resume recording** to continue after a stop. Diagnostic samples roll over at about 24 million serialized characters, retaining the newest samples. The panel reports how many were dropped, also available as adaptive.droppedSamples. Mapping and the upload queue continue independently. Export shorter sessions before rollover if every diagnostic frame matters. A reload ends the recording and discards unsaved diagnostics.
5. Observations persist in this browser's Torn site storage, accessible to scripts on that origin. Export before changing browser, device or hostname. A storage warning means changes may exist only in memory. **Local storage → Erase local map** requires confirmation and leaves diagnostics intact.

### Automatic classification and combined export

Open **Automatic classification** after a recording or import. Select a fingerprint to see its evidence. Suggestions are recomputed from locally stored observations, movement evidence, placement overrides and saved defaults. A score ranks evidence on a 0–100 scale. It is a heuristic, not a measured probability. No particular ID is hard-coded.

- **Floor** normally requires three solo visits. Two can suffice with four pre-arrival sightings and four step-supported anchors. Repeated views and successful movement add weight. Changed placements reduce the score and above 25% suppress the suggestion. Ambiguous variants, relocation, manual overrides, large footprints, suspected barriers and published contradictions also block automatic floor suggestions. Inferred floors appear in translucent grass. Use the toggle to hide them. Ground may extend under barriers.
- **Environmental layer** identifies repeated graphics seen before arrival that accompany other graphics. A stable stack of distinct IDs observed together appears in the layer inventory. Unknown layers still block a terrain proposal at a shared anchor, and contradictory labels still trigger review. A layer suggestion does not assign a specific decoration or walkability.
- **Placement reliability** in the catalogue weighs repeat sightings, pre-arrival visibility, visits and step evidence. Change flags reduce the score. A relocated or ambiguous placement scores zero. This is separate from the fingerprint score.
- **Walked** counts distinct endpoints of accepted cardinal steps in one series. Select **Local graphics preview → Show walkability evidence** for teal outlines on these cells and blue outlines on other aligned visits. Coordinate-only readouts never create visited cells.
- **Temporary** requires changes at two or more anchors covering at least half the placements, without stable repeated placements or positive pre-arrival evidence. Clipping at the viewport edge alone does not qualify. DOM reuse and occlusion can still cause false positives.
- **Possible barrier** requires two independent no-motion attempts targeting the same cardinal neighbour. Isolated adjacent taps and direction keys qualify. A long press needs an unambiguous direction and a stationary tail of at least 1.25 seconds. Each release is checked after another 1.25 seconds and can count once. Only the final stable direction counts after a turn. Cancelled or ambiguous inputs are ignored. Visits, pending readouts and published walkability suppress the hint. Two qualifying anchors can suggest a barrier fingerprint. Lag can mimic blockage. No failed attempt adds a wall.
- **Confirm suggestion** saves a Floor or Temporary default when eligible. Floor suggestions with changed placements require individual inspection. Existing labels and overrides win. Suggestions never generate public tiles automatically.

**Publication review → Export movement and graphics review** saves a private `ct-labyrinth-evidence/1` file. It separates walkability, potential barriers, environmental fingerprints and observed stacks. Check reference status and conflict reasons before considering any map edit. Coordinates with confirmed public walkability are omitted when the current reference is available. A public map edit still requires manual validation.

**Export everything** writes `labyrinth-complete.json` in the `ct-labyrinth-bundle/1` format. It contains `map`, `catalogue` with per-ID inference, `readiness`, `evidence` including the private review, `publication` including candidate tiles, `unresolved` and the current `diagnostics` or null if no samples remain. Keep it private because it contains route history. The script never uploads it. Individual exports remain available. For large sessions, save before resetting. If the combined file exceeds the import limit, also save the smaller map export for restoration.

### Comparing and reviewing discoveries

**Check map** requests the D1 publication first. The fallback looks up the latest GitHub map commit and reads that immutable map. Only a validated response replaces the last good reference. Torn PDA uses native HTTP helpers when available, followed by userscript-manager or browser support. Torn page security policy may block ordinary browser requests.

- **STALE** means the last known reference is displayed with its check time. The current revision stays null until a fresh check succeeds. Local-only mode means there is no usable reference. Open **Connection diagnostics** for the stage, transport, HTTP status or failure category and duration. Both exports include these details in `network`. No URLs, headers, exception texts, cookies or response bodies appear in diagnostics. A network or permission failure may have several possible causes.
- **Exploration overview** shows local, combined or last-viewport coverage. Tap a coordinate to inspect it. The symbols prioritize review flags and visits. Verified terrain comes from the published reference. Exploration candidates are unseen cardinal neighbors of observed positions. They may be blocked. Counts describe observed coverage, not a percentage of the entire maze.
- **Asset catalogue** groups observations by image fingerprint, size and effective label. Filter the footprint cards by unclassified, permanent, temporary or multi-cell. Cards show original pixel art for assigned permanent labels and footprint outlines for other observations.
- **Import observations** accepts a v4 map backup, combined export or mapped diagnostic recording up to 64 MB while stopped. A combined import restores the map and rechecks embedded mapped diagnostics for pre-arrival sightings, simultaneous layers and movement. It leaves the current recording intact. Import an earlier combined file to recover these details when upgrading. The session motion summary describes the active recording or the most recently replayed recording. Save before leaving the page. Standalone diagnostic replay rechecks grid alignment and label agreement, including timestamps for recovered frames. Only supported mapped samples contribute placements. Import recomputes suggestions and ignores imported scores, proposals and network state. Existing labels win. Counts merge by maximum per coordinate rather than adding duplicate backups. Export before merging. Erasing the local map removes evidence and saved labels while retaining the public reference cache.

### Generic graphics

The mapper uses nine built-in 12 × 12 pixel designs. It never copies game pixels, reads a game canvas, downloads art or exports thumbnails. Prior v4 observation backups still work. Already classified placements can be previewed immediately after import. The public website and published terrain remain separate.

1. Open **Asset catalogue** and identify an observed fingerprint with **Show visible graphics**. Choose **Default for this ID** once you have confirmed its meaning. This assigns the same tile to previous and future occurrences, including across recordings. **This placement only** takes priority. Keep ambiguous IDs unclassified and label individual placements as needed.
2. Open **Local graphics preview** after recording. Corridors use snow, floors use grass, walls use brick, obstacles use rocks, water uses ripples and decorations use a festive tree. Three gate symbols distinguish an entrance, an exit and a possible exit. These symbols represent labels and do not establish the original appearance or walkability.
3. Enable **Outline unclassified and disputed anchors** for amber review marks. Unexplored space stays dark. The preview omits temporary labels, suspected movement and conflicting variants at the same placement. Each symbol sits at the observed north-west anchor in approximate layer order. Extra cells inside a large footprint remain unconfirmed. Use the exploration overview for visits and coverage.
4. Use **Export map** for the persistent observations, defaults and overrides. **Export asset catalogue** groups placements by fingerprint with the effective label, generic tile name, evidence and layer information. **View asset metadata** provides a copyable version. The catalogue is an identification aid and contains no image data, filenames or URLs.

The catalogue retains numerical dimensions, object fitting and crop estimates for up to 512 image variants and 512 CSS background records per page. These additional details reset on reload. Fingerprints ignore query strings. Different crops can share an ID and require individual confirmation for terrain proposals. Repeated sightings can suggest persistence. Disappearance, occlusion or a reused element may produce a movement warning. Inspect these cases manually.

### Identify and correct placements

1. Record the visible area. While stationary, select **Asset catalogue → Show visible graphics**. The panel minimizes and marks one fully visible, recorded example per matching ID for eight seconds. IDs at the same anchor share a numbered badge. Reopen Mapper and select its number. Highlighting uses only the live element bounds. Movement can invalidate the scan, so scan again after moving.
2. **Highlight on game map** outlines all visible matches for the selected ID. **Highlight placement** isolates the selected instance. Use **Default for this ID** only when the classification is consistent. Choose **This placement only** to correct an individual object or explicitly mark it unclassified. **Use ID default** clears the override. The placement list marks overrides with an asterisk.
3. Inspect dimensions, transformation and the north-west to south-east footprint. Select a coordinate to list every image whose bounds include it, even if anchored elsewhere. Select a layer to inspect or correct that object. The stack uses parent z-index, image z-index and DOM order as hints. Layers from separate captures might never appear together. Missing metadata and transparent pixels limit interpretation. Very large footprints show the first 16 rows and columns.
4. Temporary, Player and Footprint labels exclude matching objects from anchor coverage and publication. The local backup keeps them in `temporaryObjects` so they can be restored. A visited position remains independent of the object label. Use **Export map** for a full backup with classifications and overrides. Use v4.5 or later for backups containing the new Water, Entrance or Exit labels.

### Prepare a publication review

Run **Check map**, then open **Publication review**. Inspect entries for blocked visits, contradictory labels, published disputes, shared anchors and multi-cell graphics. **Inspect layers** opens matching bounds when present. Correct the observations, then select **Export for review** or **View review JSON**.

- `ct-labyrinth-publication/1` contains permanent classified observations, source revision, exclusion counts and coordinate review reasons. There is no route history, unclassified or temporary asset list, diagnostic recording or image content in this report.
- `candidateTiles` contains proposed eight-field additions for unambiguous single-cell observations and recognized multi-cell terrain patterns absent from a freshly checked reference. A stale or missing reference disables suggestions. No existing tile is replaced. The mapper never expands a graphical footprint into guessed terrain or marks proposals verified. Decoration, floor, water, entrance and exit labels remain observations. A local label never verifies an exit or adds a public marker automatically.
- **Export proposed tiles** saves just eligible rows and their base revision for manual review. It is disabled without a current reference and at least one eligible row. **Export unresolved observations** separates unclassified placements, flagged evidence, coordinate-only points and session gaps. When offline it includes all active placements for later comparison. Keep this file private since it can include movement history.
- This is a manual review package. Never substitute it for data/map.json. Recheck the base revision, validate terrain and walkability, resolve disagreements with evidence, and follow the map update and SVG workflow above. The mapper performs no publication writes.

### Adaptive movement recording

Keep the map and coordinate header visible and use the normal game controls. No recording mode switch is needed. The recorder listens passively for mouse, touch and pen presses inside the viewport, and arrow or WASD movement keys when the page body or map has focus. It excludes text entry, other controls and unrelated pointer targets. It exports timing and input categories without pressed key names, pointer locations or chat. It does not move the character.

- Presses start animation-frame tracking immediately. A press lasting 350 ms enters continuous mode. The recorder keeps watching during a hold and for 1.25 seconds after release. Wait for the board to settle before stopping. A blocked press cannot create a step.
- Lightweight checks read the board offset. Grid landings trigger visible image scans. The recorder monitors coordinate text separately, checks for delayed image loads, batches local writes at 750 ms and flushes pending writes when hidden or stopped.
- The motion summary separates cardinal steps, diagonal endpoint changes, larger jumps and changes of direction. Diagonals can represent missed frames. Neither route between diagonal endpoints is inferred. Original gaps remain in diagnostics for backward compatibility. `intentChanges` tracks direction changes during a hold separately from accepted motion. `noMotion` records qualifying attempts. `skippedScans` counts deferred duplicate scans when a label disagrees with a stationary board. New offsets and labels still trigger checks.
- The coordinate observer also checks batched plain-text changes. During disagreement, aligned scans can run about every 45 ms under active tracking. Actual timing depends on the browser. The diagnostic report records `fastChecks` and chronological `coordinateUpdates`. Labels that never reach the DOM or changes while disconnected may be missed.
- `coordinateOnly` holds unique readouts without any aligned visit. They persist in the local map and v4 backups, separately from confirmed positions. A matching aligned visit clears a pending point. Repeated pending labels resolved on a later visit appear under `revisited`. Original movement gaps remain in the session history. A revisit does not reconstruct an earlier frame.
- A three-second buffer pairs observed grid-aligned snapshots with matching numeric labels that arrive early or late in the same series. Recovered frames retain the original readout and record the matching label time. A signed coordinate delay below zero means the label led the image. Ambiguous, incomplete or missing observations can remain unresolved.
- **Save JSON** retains the diagnostic format and adds an `adaptive` section with input durations, rapid presses, movement bursts, grid displacements, fractional passes, coordinate and graphical updates, scan counts, recovered frames and unresolved gaps. Times are milliseconds from recording start. Delays are measured between browser observations. They include sampling and rendering time and do not measure network latency. `passes` are diagnostic only and can overlap a later grid displacement.
- To assess a device, record separate runs along a known corridor with ten spaced taps, ten rapid taps, and a sustained press. Compare observed positions and gaps to the actual moves. Keep a blocked press as a control. Save both exports before resetting each recording.

### Local map data

- Cloud uploads default to off. Diagnostic recordings remain local. See the pairing and privacy notes above.
- The mapper independently computes the center using the observed 1,001 by 1,000 board, with X increasing east and Y increasing north. It accepts only grid-aligned frames with matching numeric readouts and complete scans. A jump between accepted positions is logged as a gap. No intermediate positions are inferred.
- `ct-labyrinth-observations/4` contains unique positions, unclassified image placements, asset counts, session gaps and review candidates. Each loaded, grid-aligned board image contributes a top-left anchor, width and height in cells, transform and fingerprint. Multiple layers can share a cell. Occupied positions and object anchors count as local evidence. An image footprint alone cannot establish terrain, identity or walkability.
- Treat local exports as unverified evidence. Review temporary objects, player graphics, trail effects and coordinate alignment before integrating observations. Never replace data/map.json with an export. No map writes, automatic gameplay, art downloads or Worker deployment are required.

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

Run `node tests/mapper-board.cjs`, `node tests/probe.cjs`, `node tests/mapper-sync.cjs`, `node tests/mapper-review.cjs`, `node tests/mapper-assets.cjs` and `node tests/mapper-learning.cjs` with Playwright and Chromium to test desktop, touch, synchronization, imports and fallback behavior. The sync test accepts MAPPER_EXPORT for a compatible v4 export. The review test uses a synthetic multi-layer fixture by default and optionally accepts the 402-object recording with overlapping bounds at (381,461). Keep recordings out of Git.
