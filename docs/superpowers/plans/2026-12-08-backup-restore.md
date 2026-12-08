# Backup & Restore Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Settings gets "Download backup" (one JSON file of all user-owned data) and "Restore from file…" (replace everything, all-or-nothing except skippable invalid records).

**Architecture:** Pure backup logic lives in `pocketbase/pb_hooks/backup_helpers.js` (unit-tested under Node). A new hook file `080_backup.pb.js` adds `GET /api/calendhd/backup` and `POST /api/calendhd/restore`. The restore runs in one `$app.runInTransaction`, sets an `$app.store()` flag that quiets the new-event push (025) and the per-routine generator (060), then runs `generateAllRoutineEvents()` once after commit. The frontend adds API calls, a small pure util, and a `BackupSection` component on the settings page.

**Tech Stack:** PocketBase 0.39+ JSVM (goja, ES5-style `var` in helpers), SvelteKit 3 / Svelte 5 runes, Vitest, Node test harnesses in `pocketbase/tests/`.

**Spec:** `docs/superpowers/specs/2026-12-08-backup-restore-design.md`

## Global Constraints

- Every `onRecord*` handler calls `e.next()` **first**, including the new early-returns (CLAUDE.md gotcha #5; `node pocketbase/tests/hookChain.test.cjs` enforces it).
- Inside route callbacks, `require()` helpers and define constants **inside the callback body** (gotcha #1).
- JSON fields read in JSVM go through `helpers.parseJsonField` (gotcha #2). For export, `JSON.parse(JSON.stringify(record))` yields the API shape. Task 2's live test proves json fields survive the round trip.
- Backup envelope: `format: "calendhd-backup"`, `version: 1`, `exported_at` (ISO), `schema` (newest repo migration filename), `collections`.
- Included collections, insert order: `categories`, `templates`, `routine_templates`, `events`, `calendar_subscriptions`, `external_event_reminders`, `external_event_pauses`, `user_settings`.
- Excluded: `external_events`, `scheduled_reminders`, `external_scheduled_reminders`, `push_subscriptions`, `users`.
- Stripped on export: `user`, `created`, `updated`, `collectionId`, `collectionName`, `expand`; plus `last_refreshed`, `error_message` on `calendar_subscriptions`.
- Record ids are preserved; `user` is set to the authenticated user on restore.
- Store flag key: `"calendhd.restoring"`.
- Only **field-validation** failures are skippable (detected by `txApp.validate(record)` throwing before `txApp.save`). Anything else aborts the transaction.
- UI copy: all strings in `en.json` **and** `sv.json` under `settings.backup.*`, key-balanced; no `|| 'fallback'` pattern.
- Download filename: `calendhd-backup-YYYY-MM-DD.json` (local date).
- localStorage key for last backup: `calendhd.lastBackupAt`, try/catch-guarded.

## Review Focus

1. **Restoring a backup taken on an earlier day.** Today's and tomorrow's routine steps must exist exactly once afterwards (Task 3 live test).
2. **Restoring onto a fresh install whose singleton user id differs from the backup's.** Everything is owned by the current user and visible (Task 3: exported files contain no `user`, restore sets it; asserted by listing through the API as the current user).
3. **A record invalid under current rules** (e.g. category `name` > 100 chars). That record is skipped and reported, its events are kept with `category` cleared, and the rest is restored (Task 3 live test).
4. **Picking a file that isn't a calenDHD backup** (random JSON, invalid JSON, a backup with `version: 2`). Nothing changes, and there's a clear error (Task 1 unit tests + Task 3 live 400 case + Task 4 `summarizeBackup` returns `null`).
5. **A backup whose `schema` is newer than the server's** is refused with code `schema_too_new`, data unchanged (Task 1 unit + Task 3 live).

---

### Task 1: Pure backup helpers

**Files:**
- Create: `pocketbase/pb_hooks/backup_helpers.js` (plain CommonJS, ES5 `var`, no `.pb.js` suffix so PB doesn't load it as a hook; deployments already copy the whole `pb_hooks/` dir)
- Test: `pocketbase/tests/backup.test.cjs` (load with the `pbRequire` CJS-wrapper pattern from `trmnlFeed.test.cjs`)

**Interfaces:**
- Produces (all on `module.exports`):
  - `FORMAT` = `"calendhd-backup"`, `VERSION` = `1`
  - `COLLECTIONS: string[]`, the insert order from Global Constraints
  - `DERIVED_COLLECTIONS: string[]` = `["external_scheduled_reminders","external_events","scheduled_reminders"]`
  - `DELETE_ORDER: string[]` = `["external_event_reminders","external_event_pauses", ...DERIVED_COLLECTIONS, "events","routine_templates","templates","categories","calendar_subscriptions","user_settings"]`
  - `RELATIONS: { [collection]: { [field]: { to: string, required: boolean } } }` = templates.category→categories (optional); events.category→categories (optional); events.routine_template→routine_templates (optional); external_event_reminders.subscription and external_event_pauses.subscription→calendar_subscriptions (required)
  - `shapeForExport(collection: string, apiRecord: object) -> object`: copy minus stripped fields
  - `isNewerSchema(a: string, b: string) -> boolean`: true when migration filename `a` sorts after `b`; empty/missing `a` → false
  - `validateBackup(obj: any, serverSchema: string) -> { ok: true } | { ok: false, code: string, message: string }`. Codes: `not_backup` (not an object / wrong `format`), `version_too_new` (`version > VERSION` or not a number), `schema_too_new`, `bad_collection` (an included key present but not an array; missing keys are allowed and mean empty), `missing_id` (record without a non-empty string `id`), `dangling_relation` (a non-empty relation value whose target id isn't in the file)
  - `resolveRelations(collection: string, rec: object, skipped: { [key: string]: true }) -> { rec: object | null, cleared: number }`. `skipped` keys are `"<collection>:<id>"`. Optional relation to a skipped target → value set to `""`, `cleared++`. Required relation to a skipped target → `rec: null`. Returns a copy; never mutates input.
  - `recordLabel(rec: object) -> string`: `title` || `name` || `ical_uid` || `id`

- [ ] **Step 1: Write failing tests in `pocketbase/tests/backup.test.cjs`** (same `check()` harness; exit 1 on failure). Cases:
  - `shapeForExport('events', {id:'e1', user:'u', created:'x', updated:'y', collectionId:'c', collectionName:'events', expand:{}, title:'T', recurrence_rule:{frequency:'weekly'}})` deep-equals `{id:'e1', title:'T', recurrence_rule:{frequency:'weekly'}}`
  - `shapeForExport('calendar_subscriptions', {id:'s1', url:'https://a', last_refreshed:'z', error_message:'boom'})` has no `last_refreshed` / `error_message`
  - `validateBackup({format:'nope'}, '0015_x.js').code === 'not_backup'`; `validateBackup(null, ...)` → `not_backup`
  - `version: 2` → `version_too_new`
  - `schema: '0016_future.js'` with server `'0015_template_recurrence.js'` → `schema_too_new`; same schema → ok; missing schema → ok
  - `collections.events = {}` → `bad_collection`
  - event without `id` → `missing_id`
  - event `category: 'nope'` with no such category → `dangling_relation`; `category: ''` → ok
  - minimal valid file (all eight arrays, one category, one event pointing at it) → `{ok:true}`
  - `resolveRelations('events', {id:'e1', category:'c1'}, {'categories:c1':true})` → `{rec:{id:'e1', category:''}, cleared:1}`
  - `resolveRelations('external_event_pauses', {id:'p1', subscription:'s1'}, {'calendar_subscriptions:s1':true}).rec === null`
  - `recordLabel({id:'x', title:'Dentist'}) === 'Dentist'`, `recordLabel({id:'x'}) === 'x'`

- [ ] **Step 2: Run and see it fail**
  Run: `node pocketbase/tests/backup.test.cjs`
  Expected: crash / FAIL (module not found)

- [ ] **Step 3: Implement `backup_helpers.js`** with the exports above.

- [ ] **Step 4: Run and see it pass**
  Run: `node pocketbase/tests/backup.test.cjs`
  Expected: exit 0, no `FAIL:` lines

CI already runs every `pocketbase/tests/*.test.cjs` (`ci.yml:46`), so no workflow change is needed.

- [ ] **Step 5: Commit**
  `git add pocketbase/pb_hooks/backup_helpers.js pocketbase/tests/backup.test.cjs && git commit -m "feat(backup): pure backup validation and shaping helpers"`

---

### Task 2: Export route

**Files:**
- Create: `pocketbase/pb_hooks/080_backup.pb.js`
- Modify: `pocketbase/tests/integration.live.cjs` (new section before the final "no load errors" check)

**Interfaces:**
- Consumes: Task 1 `COLLECTIONS`, `shapeForExport`, `FORMAT`, `VERSION`
- Produces: `GET /api/calendhd/backup` → 200 JSON envelope; 401 `{error}` without auth. Sets header `Content-Disposition: attachment; filename="calendhd-backup-YYYY-MM-DD.json"`

- [ ] **Step 1: Write the failing live test section.** Use the existing `token`/`userId`. Create a category, a template with `category`, and a routine (`is_active: true`, `schedule: {days: [all seven], time: "06:00"}`, two steps). This generates today's routine events. Then call `GET /api/calendhd/backup`. Assert:
  - status 200, `format === 'calendhd-backup'`, `version === 1`, `schema` matches `/^\d{4}_.+\.js$/`
  - `collections.events` contains the earlier `'IT recurring'` event, with `recurrence_rule.frequency === 'weekly'` (a parsed object, not bytes) and no `user` key
  - `collections.routine_templates[0].steps` is an array of length 2
  - every included collection key is present and an array
  - without a token → 401
  Keep the parsed body in a variable `backup` for Task 3.

- [ ] **Step 2: Run and see it fail**
  Run: `node pocketbase/tests/integration.live.cjs` (needs `pocketbase/pocketbase` binary, or `PB_BIN=...`)
  Expected: FAIL on the backup assertions (404)

- [ ] **Step 3: Implement the GET route in `080_backup.pb.js`.**
  - Auth check as in `040_notification_test.pb.js:29-33`.
  - For each collection: `$app.findAllRecords(name, $dbx.hashExp({ user: uid }))` → `JSON.parse(JSON.stringify(rec))` → `shapeForExport`.
  - `schema`: newest **repo** migration:
    `SELECT file FROM _migrations WHERE file GLOB '[0-9][0-9][0-9][0-9]_*.js' ORDER BY file DESC LIMIT 1`
    via `$app.db().newQuery(...).one(model)` with `new DynamicModel({ file: "" })`. The GLOB excludes PocketBase's own timestamp-named system migrations, which would otherwise sort first.
  - Put the schema lookup in a helper `currentSchema(app)` inside `backup_helpers.js` (not unit-tested; covered live), because Task 3 needs it too.

- [ ] **Step 4: Run and see it pass**
  Run: `node pocketbase/tests/integration.live.cjs` → exit 0. Also `node pocketbase/tests/hookChain.test.cjs` → exit 0.

- [ ] **Step 5: Commit** — `feat(backup): GET /api/calendhd/backup export route`

---

### Task 3: Restore route + quieting hooks

**Files:**
- Modify: `pocketbase/pb_hooks/080_backup.pb.js` (add POST route)
- Modify: `pocketbase/pb_hooks/025_new_event_notification.pb.js` (early return)
- Modify: `pocketbase/pb_hooks/060_routine_generator.pb.js` (early return in all three `onRecord*` handlers; **not** the cron)
- Modify: `pocketbase/tests/integration.live.cjs`

**Interfaces:**
- Consumes: Task 1 `validateBackup`, `COLLECTIONS`, `DELETE_ORDER`, `resolveRelations`, `recordLabel`; Task 2 `currentSchema`; `pb_helpers.generateAllRoutineEvents()`
- Produces: `POST /api/calendhd/restore` with the backup JSON as the body →
  - 200 `{ ok: true, counts: { [collection]: number }, skipped: [{ collection, id, label, reason }], cleared: number }`. `reason` is the validation error string or `"parent skipped"`.
  - 400 `{ ok: false, code, message }` for a failed `validateBackup`; 401 without auth; 500 `{ ok: false, code: "restore_failed", message }` if the transaction aborts

- [ ] **Step 1: Write failing live tests.** Continue after Task 2's section:
  1. **Quiet + exact round trip:** `notify_new_events` is already on. Rename the category, delete the template, create an extra event `'IT extra'`. POST `backup` to restore → 200, `skipped.length === 0`. Assert:
     - the category's name is back
     - the template exists again with the same id
     - `'IT extra'` is gone
     - routine events for today: count per `(routine_template, routine_step_index)` is exactly 1
     - `scheduled_reminders` has 1 row for the `'IT recurring'` id
     - pb.log gained **no** `[new-event-notify]` line after the restore started (record the log length before POST and inspect only the new tail)
  2. **Earlier-day backup:** clone `backup`, drop every event with a non-empty `routine_template`, then POST. Today's routine events exist again, each `(routine, step)` exactly once.
  3. **Skip + clear:** clone `backup`, set the category's `name` to 101 × `'x'`, POST → 200. `skipped` has one entry with `collection === 'categories'`. The template still exists with `category === ''`, and `cleared >= 1`.
  4. **Rejections leave data unchanged:** snapshot the event count. POST `{format:'nope'}` → 400 `not_backup`. POST a clone with `schema: '9999_future.js'` → 400 `schema_too_new`. The event count is unchanged.
  5. **Foreign user id:** set `user: 'aaaaaaaaaaaaaaa'` on every record of a clone (simulating a file from another install; the route must ignore/overwrite it). POST → 200, and the events list as the current user is non-empty.

- [ ] **Step 2: Run and see it fail** — `node pocketbase/tests/integration.live.cjs` → FAIL (404 on restore)

- [ ] **Step 3: Add the early returns.** At the top of each affected handler, **after** `e.next()`:
  `if ($app.store().has("calendhd.restoring")) return;`
  025: the one handler. 060: the create, update and delete handlers.

- [ ] **Step 4: Implement the POST route.** Order of operations:
  1. auth; `var body = e.requestInfo().body`
  2. `validateBackup(body, currentSchema($app))` → 400 on failure
  3. `$app.store().set("calendhd.restoring", true)`; `try { … } finally { $app.store().remove("calendhd.restoring") }`
  4. inside `$app.runInTransaction(function(txApp){…})`:
     - for each name in `DELETE_ORDER`: `txApp.findAllRecords(name, $dbx.hashExp({user: uid}))`, then `txApp.delete` each
     - for each name in `COLLECTIONS`, for each record: `resolveRelations` with the running `skipped` map. If `rec === null`, add to `skipped` with reason `"parent skipped"` and continue. Otherwise build `new Record(txApp.findCollectionByNameOrId(name))`, `record.set("id", rec.id)`, set every other key that exists in the collection's fields (`collection.fields.getByName(k)` non-null; unknown keys are ignored), then `record.set("user", uid)`.
     - `try { txApp.validate(record) } catch (err) { skipped.push(...); skippedMap[name+":"+rec.id] = true; continue }`, then `txApp.save(record)` **outside** that try (a save failure aborts)
  5. after the transaction (still inside the `try`): `require(\`${__hooks}/pb_helpers.js\`).generateAllRoutineEvents()`
  6. Body size: confirm PocketBase's default request body limit for custom routes is well above ~5 MB. If it isn't, raise it for this route only (e.g. `$apis.bodyLimit(...)` middleware as the route's extra argument).
  7. Return 200 with `counts` (saved per collection), `skipped`, `cleared`. Wrap the transaction in try/catch → 500 `restore_failed`.

  **Timing check (from the spec):** if the `no [new-event-notify]` or `exactly once` assertions fail because after-success hooks run *after* the `finally`, stop and report. Don't work around it. The spec calls for a different flag mechanism in that case.

- [ ] **Step 5: Run and see it pass**
  Run: `node pocketbase/tests/integration.live.cjs && node pocketbase/tests/hookChain.test.cjs && node pocketbase/tests/newEventNotify.test.cjs`
  Expected: all exit 0. If `newEventNotify.test.cjs` mocks `$app` without `store()`, add `store: () => ({ has: () => false })` to its mock.

- [ ] **Step 6: Commit** — `feat(backup): POST /api/calendhd/restore, transactional, quiet hooks`

---

### Task 4: Frontend API, types and pure util

**Files:**
- Modify: `src/lib/types/index.ts`
- Modify: `src/lib/api/pocketbase.ts`
- Create: `src/lib/utils/backup.ts`; export it from `src/lib/utils/index.ts`
- Test: `src/lib/utils/backup.test.ts`

**Interfaces:**
- Produces types: `BackupFile { format: 'calendhd-backup'; version: number; exported_at: string; schema?: string; collections: Record<string, Array<Record<string, unknown>>> }`, `RestoreSkipped { collection: string; id: string; label: string; reason: string }`, `RestoreResult { ok: true; counts: Record<string, number>; skipped: RestoreSkipped[]; cleared: number }`, `BackupSummary { exportedAt: Date; events: number; routines: number; categories: number; templates: number }`
- Produces API (via `getPocketBase().send`): `fetchBackup(): Promise<BackupFile>`, `restoreBackup(file: BackupFile): Promise<RestoreResult>` (throws on non-2xx; the SDK's `ClientResponseError.response.message` carries the server message), `syncSubscriptionNow(id: string): Promise<void>` (POST `/api/subscriptions/${id}/sync`)
- Produces util: `summarizeBackup(raw: unknown): BackupSummary | null`, `backupFilename(d: Date): string`, `getLastBackupAt(): Date | null`, `setLastBackupAt(d: Date): void`

- [ ] **Step 1: Write failing tests `backup.test.ts`:**
  - `summarizeBackup({format:'calendhd-backup', version:1, exported_at:'2026-11-12T10:00:00Z', collections:{events:[{},{}], routine_templates:[{}], categories:[], templates:[{}]}})` → `{events:2, routines:1, categories:0, templates:1}`, and `exportedAt.toISOString() === '2026-11-12T10:00:00.000Z'`
  - `summarizeBackup({foo:1})`, `summarizeBackup(null)`, `summarizeBackup('x')` → `null`
  - missing collection keys count as 0
  - `backupFilename(new Date(2026, 11, 8, 23, 30)) === 'calendhd-backup-2026-12-08.json'`
  - `getLastBackupAt()` returns `null` without throwing in the node env (no `localStorage`)
- [ ] **Step 2:** `npx vitest run src/lib/utils/backup.test.ts` → FAIL
- [ ] **Step 3:** Implement the types, API functions and util.
- [ ] **Step 4:** `npx vitest run src/lib/utils/backup.test.ts` → PASS; `npm run check` → 0 errors
- [ ] **Step 5: Commit** — `feat(backup): frontend API, types and backup util`

---

### Task 5: Settings "Backup" section + i18n

**Files:**
- Create: `src/lib/components/settings/BackupSection.svelte`, `src/lib/components/settings/index.ts`
- Modify: `src/lib/components/index.ts` (`export * from './settings';`)
- Modify: `src/routes/settings/+page.svelte` (render `<BackupSection />` as the last `<section>`, after Timezone)
- Modify: `src/lib/i18n/locales/en.json`, `sv.json`

**Interfaces:**
- Consumes: Task 4 API + util; stores `settingsStore.load()`, `categoriesStore.load()`, `templatesStore.load()`, `routinesStore.load()`, `calendar.loadEvents()`; `Modal` (`open`, `title`, `onclose`, `footer` snippet), `Button` (`variant: 'primary' | 'secondary' | 'danger'`), `toast` from svelte-sonner

**Behaviour** (layout and copy from the spec's mockups; section styling matches the existing settings `<section>`s):
- Description line + "Last backup from this device: {date}" / "Never" (date formatted with the app's date utils)
- **Download backup:** `fetchBackup()` → `Blob([JSON.stringify(file, null, 2)], {type:'application/json'})` → temporary `<a download={backupFilename(new Date())}>` click → `setLastBackupAt(new Date())` → success toast. Button disabled while loading.
- **Restore from file…:** hidden `<input type="file" accept=".json,application/json">`. Read with `file.text()`, `JSON.parse` in try/catch. If `summarizeBackup` returns `null` or parsing fails → error toast `settings.backup.notABackup`. Otherwise open the confirm modal showing date + counts, the "replaces everything" warning and the tip, with **Cancel** and **Replace everything** (`variant="danger"`).
- On confirm: `restoreBackup(file)` → reload all five stores → for each subscription in the restored file with `is_active`, call `syncSubscriptionNow(id)` without awaiting; errors are ignored (the subscriptions page shows them). Success toast. If `skipped.length > 0`, open a second modal listing each skipped `label` and `reason`, with a line saying "Everything else was restored." On error → error toast with the server message; the confirm modal closes.
- Reset the file input value after each pick, so choosing the same file again works.

i18n keys (all under `settings.backup`): `title`, `description`, `lastBackup`, `never`, `download`, `downloaded`, `restore`, `notABackup`, `confirmTitle`, `confirmSummary` (with `{date}`, `{events}`, `{routines}`, `{categories}`, `{templates}`), `confirmWarning`, `confirmTip`, `confirmButton`, `restored`, `restoreFailed`, `skippedTitle`, `skippedIntro`, `cancel`. Swedish translations must be real Swedish, not copies.

- [ ] **Step 1:** Add the i18n keys to both files; run the key-balance snippet from CLAUDE.md → prints `[] []`
- [ ] **Step 2:** Build the component and wire it in
- [ ] **Step 3:** `npm run check` → 0 errors; `npm run lint` → clean; `npm run test` → all pass
- [ ] **Step 4: Manual verification** against a scratch PocketBase (see the memory notes on scratch PB + headless Chromium CDP). Download a backup, delete a category, restore the file, and confirm the category is back. Pick a non-backup JSON file → error toast. Pick a backup with an over-long category name → skipped modal lists it.
- [ ] **Step 5: Commit** — `feat(backup): settings backup section with download and restore`

---

### Task 6: Docs + release

**Files:**
- Modify: `CLAUDE.md`. Hooks list: add `080_backup.pb.js` and `backup_helpers.js` (must ship alongside hooks). Custom routes: the two routes. Testing: `pocketbase/tests/backup.test.cjs`, `src/lib/utils/backup.test.ts`. JSVM gotchas: add rule **6. Migrations and backups.** A migration that makes existing data invalid (new required field, tighter select values / max length) must add a transform in the restore path for older backups; purely additive optional fields need nothing. Bump `VERSION` in `backup_helpers.js` only when the file envelope or record shaping changes.
- Modify: `ha-addon/calendhd/config.yaml` `version: "1.17.0"`; `ha-addon/calendhd/CHANGELOG.md` new `## 1.17.0` entry describing backup & restore in user terms.

- [ ] **Step 1:** Make the edits
- [ ] **Step 2:** Full verification: `npm run lint && npm run test && node pocketbase/tests/backup.test.cjs && node pocketbase/tests/hookChain.test.cjs && node pocketbase/tests/integration.live.cjs`. All exit 0.
- [ ] **Step 3: Commit** — `docs: backup & restore — release addon 1.17.0`
