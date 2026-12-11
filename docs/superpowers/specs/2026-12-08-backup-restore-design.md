# Backup & restore — design

Date: 2026-12-08 · Status: awaiting approval

## Intent

A **safety net**. If the database is corrupted, an update goes wrong, something is
deleted by mistake, or the server dies, the household can get its calendar back.
The user chose a **manual** flow: they press a button, get a file, and keep it
wherever they like. Restoring that file must reliably put the calendar back exactly
as it was.

Who it's for: the household running a calenDHD instance (HA add-on or Docker). HA
add-on users already get PocketBase's data inside HA's own backups (`map:
config:rw` → `/config/calendhd/`), but that is opaque and all-or-nothing for the
whole HA install. Docker users have nothing. This feature gives both a portable file
they can see and own.

## Goals

- One-click **Download backup** in Settings → a single JSON file containing all
  user-owned data.
- **Restore from file** in Settings → replaces the current calendar with the file's
  contents, **all-or-nothing**. A failed restore changes nothing.
- A restore must not cause side effects the user didn't ask for: no flood of "New
  event added" pushes, and no duplicated routine events.
- A restore *should* bring back the things that depend on the data. Reminders get
  rescheduled, and external calendars come back after re-syncing.
- Works on a fresh install too, e.g. after the server died. That instance has a
  different singleton user id.

## Non-goals

- Automatic / scheduled backups (considered, the user explicitly chose manual).
- Merging a backup into existing data. Restore replaces.
- Partial restore (e.g. "only routines").
- Export to `.ics` / other calendar apps (separate feature, #8 in the original list).
- Backing up regenerable data: external events, scheduled reminders, push
  subscriptions.
- Encryption of the file. It's the household's own data on their own device,
  and the security model already treats network reach as full access.

## Anti-goals (would make this a failure even if it "works")

- A restore that can leave the calendar half-replaced.
- A restore that sends dozens of push notifications to every device.
- Duplicate routine events after restore.
- A backup file that silently can't be restored after a future schema migration.

## Approaches considered

1. **Browser-only.** The frontend reads every collection and builds the file; restore
   deletes and re-creates records through the SDK. No server work, but restore
   is hundreds of requests and not atomic. A dropped connection leaves half a
   calendar. Suppressing hook side effects from the client is awkward.
2. **Server routes in a new hook file. Chosen by the user.** `GET
   /api/calendhd/backup` and `POST /api/calendhd/restore`. Restore runs in one DB
   transaction, and the server can quiet the push/routine hooks while it runs.
   More work, and it falls under the PocketBase JSVM gotchas, so it needs tests.
3. *Dropped:* documenting `pb_data` copies / PocketBase admin backups. Both need shell or
   superuser access; the app's singleton account isn't a superuser.

## What's in the file

```json
{
  "format": "calendhd-backup",
  "version": 1,
  "exported_at": "2026-12-08T19:04:00.000Z",
  "schema": "0015_template_recurrence.js",
  "collections": {
    "categories": [ { "id": "...", "name": "...", ... } ],
    "templates": [ ... ],
    "routine_templates": [ ... ],
    "events": [ ... ],
    "calendar_subscriptions": [ ... ],
    "external_event_reminders": [ ... ],
    "external_event_pauses": [ ... ],
    "user_settings": [ ... ]
  }
}
```

- **Included collections (user-owned):** `categories`, `templates`,
  `routine_templates`, `events`, `calendar_subscriptions`,
  `external_event_reminders`, `external_event_pauses`, `user_settings`.
- **Excluded (regenerable or device-bound):** `external_events` (re-synced from the
  feeds), `scheduled_reminders` and `external_scheduled_reminders` (rebuilt by
  hooks), `push_subscriptions` (tied to a browser/device; each device re-opts-in),
  `users`.
- **Record ids are kept**, so cross-record relations (event → category,
  event → routine_template, override → subscription, etc.) stay valid without
  remapping.
- **`user` fields are dropped on export** and set to the *current* authenticated user
  on restore. This is what makes a backup restorable on a fresh install, where the
  singleton user has a different id.
- **System fields `created`/`updated` are not exported.** CLAUDE.md gotcha #3: they
  aren't exposed on JS-defined collections.
- **Sync-state fields on `calendar_subscriptions`** (`last_refreshed`,
  `error_message`) are dropped, so restored subscriptions look "never synced" and
  get re-synced.
- Field values are exported in their API shape. JSON fields go through
  `helpers.parseJsonField()` (gotcha #2) so the file holds real JSON, not byte arrays.

## Server: `pocketbase/pb_hooks/080_backup.pb.js`

Both routes require auth (`e.auth`, same pattern as `040_notification_test`) and
operate only on records whose `user` is the authenticated user.

### `GET /api/calendhd/backup`

Builds the object above for the auth user and returns it as JSON with
`Content-Disposition: attachment; filename="calendhd-backup-YYYY-MM-DD.json"`.
`app_version` only exists in the frontend (`__APP_VERSION__`), so the server
omits it. It's informational only.

### `POST /api/calendhd/restore`

Body: the backup JSON.

1. **Validate everything before touching data.** `format` must be
   `"calendhd-backup"`. `version` must be ≤ the highest version this server
   understands (reject newer files with a clear error). Every collection key must be
   an array. Every record must have an `id`. Relations must point at ids that exist
   in the file, or be empty. On failure, return 400 with a machine-readable `code` and
   change nothing.
2. **Set the "restoring" flag** (see below).
3. **In one `$app.runInTransaction(txApp => …)`:**
   - Delete the auth user's existing records in the included collections, plus their
     `external_events`, `scheduled_reminders`, `external_scheduled_reminders`.
     Children go before parents: overrides/pauses → events → routine_templates →
     templates → categories → subscriptions → user_settings, plus the derived ones.
   - Insert the file's records, parents first: categories → templates →
     routine_templates → events → calendar_subscriptions →
     external_event_reminders → external_event_pauses → user_settings. Each
     keeps its id and gets `user` = auth user.
   - **Fields missing from the file are left at PocketBase's zero value.** These are
     zero values, *not* migration defaults.
   - Field validators (required, max length, select values, url) only run at
     `txApp.save()`. See "Schema drift" below for what happens when a record fails.
4. **Clear the flag** in a `finally`.
5. **After commit, run `helpers.generateAllRoutineEvents()` once.** A backup from an
   earlier day won't contain today's or tomorrow's routine steps. The generator is
   idempotent per (routine, step, day) (`pb_helpers.js` `generateEventsForRoutine`
   skips existing rows), so this fills the gap without duplicating the steps that were
   restored. *(Our call, from the builder check.)*
6. Return `{ ok: true, counts: { events: n, ... } }`.

### Quieting side effects during restore

All `onRecordAfter*Success` hooks fire for `txApp.save()` too. During a restore:

| Hook | On restore it should… | How |
|---|---|---|
| `025_new_event_notification` | **not** push per event | early-return (after `e.next()`) when restoring |
| `060_routine_generator` (create / update / delete) | **not** regenerate per routine. Routines are inserted *before* their events, so a per-create run would duplicate the restored steps | early-return (after `e.next()`) when restoring |
| `010_reminder_scheduler` | **still run**, so restored events get reminders | unchanged |
| `015_external_reminder_scheduler` | still run (harmless; external events arrive with the next sync) | unchanged |

**The flag:** `$app.store().set("calendhd.restoring", true)` before the transaction,
`$app.store().remove(...)` in `finally`. `$app.store()` is Go-side and shared across
the separate goja runtimes, unlike module-level JS variables (gotcha #1).
Hooks check `$app.store().has("calendhd.restoring")`. Every one of these hooks must
still call `e.next()` first (gotcha #5).

**Must verify empirically (the builder owns this):** that in PB 0.39+
the after-success hooks for records saved inside `runInTransaction` fire **before**
the `finally` clears the flag. If they're deferred until after the route returns,
the flag approach doesn't work, and the builder must pick another mechanism,
e.g. a marker the hooks read that is cleared by the next request or after N seconds.
The live integration test below is what proves it.

### Schema drift (old backups on new servers, new backups on old servers)

- The file records `schema`: the filename of the newest applied migration, read
  from PocketBase's `_migrations` table at export. Restore **refuses a file whose
  `schema` is newer than the server's** with "This backup is from a newer calenDHD.
  Update first." That prevents silently dropping fields the older server doesn't
  know (e.g. `templates.recurrence_rule` before 0015). *(Our call.)*
- `version` is the **file format** version. It changes only when the envelope or the
  record shaping changes, not on every migration.
- **Rule for future migrations** (goes in CLAUDE.md next to the JSVM gotchas): a
  migration that makes old data invalid (new required field, tighter select values
  or max length) must also add a transform in the restore code that fixes up older
  records. Additive optional fields need nothing.
- **When a record still fails validation: skip it, restore the rest, report it.**
  *(User's decision.)* In a real emergency, getting almost everything back beats
  getting nothing.
  - Only **field-validation errors** from `txApp.save()` are skippable. Any other error
    (DB error, crash, malformed file caught in step 1) still aborts the whole
    transaction, so the calendar is never left half-replaced.
  - **Knock-on effects of a skipped record** *(our call)*. If a record points at one
    that was skipped through an **optional** relation (e.g. an event's category or
    routine_template), the relation is cleared and the record is kept. The event
    survives as a plain event. Through a **required** relation (e.g. an override or
    pause → its subscription), the child is skipped too and reported with reason
    "parent skipped".
  - The response gains `skipped: [{ collection, id, label, reason }]`, where `label` is
    the title or name, and `reason` is the field errors or "parent skipped". It also
    gains `cleared: n`, the count of relations cleared.

### Reminders and atomicity

Reminders (`010`) and external-reminder rows (`015`) are derived data. They're
**rebuilt by the existing hooks after the commit, best-effort, outside the
all-or-nothing guarantee.** That's consistent with leaving them out of the file. Those
hooks write through `$app`, not `txApp`. The builder's live test must confirm that in
PB 0.39+ the after-success hooks for records saved inside `runInTransaction`
fire after the commit (no deadlock on SQLite's write lock, no writes escaping the
transaction). If they turn out to run inside the transaction, quiet `010` as well and
have the restore route schedule reminders itself after the commit. Don't convert the
existing hooks to `e.app`. *(Our call.)*

### After restore: external calendars

The frontend calls the existing `POST /api/subscriptions/{id}/sync` for each
restored active subscription right after a successful restore, so external events
reappear immediately instead of within ~15 min. It does this without blocking: a failed
sync just shows the usual subscription error.

## Frontend: Settings → "Backup" section

A new `<section>` at the bottom of `src/routes/settings/+page.svelte`, styled like the
other sections.

```
┌ Backup ───────────────────────────────────────────┐
│ Save a copy of your whole calendar to a file.     │
│ Last backup from this device: 12 Nov 2026         │
│                                                   │
│ [ Download backup ]   [ Restore from file… ]      │
└───────────────────────────────────────────────────┘
```

- **Download backup:** fetches `GET /api/calendhd/backup` with the PocketBase auth
  token and saves the result as a Blob download. On success, stores the date in
  localStorage (`calendhd.lastBackupAt`, try/catch-guarded like `weekLayout`) to
  drive the "Last backup" line ("Never" if unset). Per device, deliberately: it
  answers "do *I* have a recent copy?". *(Our call. Drop it if it feels like clutter.)*
- **Restore from file…:** file picker (`.json`) → parse client-side → if it's not a
  calenDHD backup, show an error toast and stop. Otherwise open a confirm `Modal`:

  ```
  Restore this backup?
  From 12 Nov 2026 · 214 events · 6 routines · 9 categories · 3 templates
  This replaces everything currently in your calendar. It can't be undone.
  Tip: download a backup of the current state first.
                                  [ Cancel ]  [ Replace everything ]
  ```
  On confirm: POST the file. If `skipped` is non-empty, show a modal after
  the restore listing what couldn't be restored and why, by name (not ids). On success,
  reload the stores (calendar, categories,
  templates, routines, settings), kick subscription syncs, show a success toast. On
  error, show the server's message; nothing changed.
- All strings go in `en.json` + `sv.json`, key-balanced (CLAUDE.md snippet).

## Tests

- **Node unit test** (`pocketbase/tests/backup.test.cjs`, mocked-globals style like
  `trmnlFeed.test.cjs`): validation (wrong format, newer version, dangling relation,
  missing id) and record shaping (`user` stripped, sync-state stripped, json fields
  parsed). Put the pure parts in `pb_helpers.js` so they're testable.
- **Live integration** (extend `integration.live.cjs`): create categories, a
  routine (which generates events), a normal event with a reminder, a template, and
  settings with `notify_new_events = true` → export → change/delete things →
  restore → assert:
  - records match the export (ids, fields)
  - **no duplicate routine events** (same count as before)
  - restoring a backup **dated an earlier day** still yields today's and tomorrow's
    routine steps, each exactly once
  - a file whose `schema` is newer than the server's is refused, data unchanged
  - a file with one invalid record (e.g. a category name over `max`) restores everything
    else, reports that record in `skipped`, and keeps its events with the category
    cleared
  - reminders exist in `scheduled_reminders` for the restored event
  - the push hook was quiet. Observable how is the builder's call: e.g. no push
    attempt logged, or a counter
  - a malformed file returns 400 and the data is unchanged
  - restore works when the backup's `user` differs from the current user
- `hookChain.test.cjs` must still pass (every edited handler still calls `e.next()`).

## Release & docs

- CLAUDE.md: add the two routes to "Custom routes", `080_backup.pb.js` to Hooks, the
  new test files to Testing.
- Bump `version:` in `ha-addon/calendhd/config.yaml` + `CHANGELOG.md` entry.

## Left to the builder

- Exact deletion/insert mechanics in JSVM (`txApp.findRecordsByFilter` +
  `txApp.delete`, new `Record(collection)` + `txApp.save`). Use `{ batch }` sizes
  under 500 if any SDK listing is involved (gotcha #4).
- How the frontend makes the authenticated download (SDK `send` vs `fetch` with
  the auth header).
- Body size: check PocketBase's default request body limit is comfortably above
  a realistic backup (thousands of events ≈ low MB). Raise it for this route if
  needed.
