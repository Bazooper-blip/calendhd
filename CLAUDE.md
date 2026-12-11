# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

calenDHD is a calm, ADHD-friendly calendar PWA for neurodivergent minds. It's a client-only SvelteKit app that reads and writes directly to PocketBase (server-first — the offline/Dexie layer was removed in 1.6.6). Each instance serves as a singleton calendar for a single household — there is no multi-user authentication or household sharing; the app auto-logs in a home account (`home@calendhd.local`).

**Security model:** the network perimeter is the trust boundary. Anyone who can reach the URL has full access to the calendar. The singleton-account password is generated per-deployment by the addon init script (`/config/calendhd/.singleton-password`) and exposed to the frontend via `GET /api/calendhd/bootstrap` — there is **no** hardcoded password in the static bundle. Front the addon with Cloudflare Access, an SSL reverse proxy with auth, or LAN-only access for non-public deployments. See `pocketbase/pb_hooks/005_singleton_init.pb.js`.

## Commands

```bash
npm run dev          # Start dev server (http://localhost:5173)
npm run build        # Production build (static adapter → build/)
npm run preview      # Preview production build
npm run check        # Type checking (svelte-kit sync + svelte-check + service-worker tsc)
npm run check:watch  # Type checking in watch mode
npm run test         # Run Vitest unit tests
npm run lint         # Biome + the same checks as `check`
```

PocketBase must be running separately for backend features (requires PocketBase 0.39+):
```bash
cd pocketbase && ./pocketbase serve   # Starts on http://127.0.0.1:8090
```

Environment variables are documented in `.env.example` (PocketBase URL, optional VAPID keys for push).

Home Assistant addon release: bump `version:` in `ha-addon/calendhd/config.yaml` (+ `CHANGELOG.md`) and merge to `main` — `.github/workflows/addon.yml` builds and publishes the image to GHCR, which HA pulls. Local test build: `ha-addon/build-local.sh [amd64|aarch64]` (needs Docker).

## Architecture

### Client-Only PWA (No SSR)

SSR is disabled (`export const ssr = false` in `+layout.ts`). The app is built as a static SPA using `@sveltejs/adapter-static` with `fallback: 'index.html'` for client-side routing. The service worker (`src/service-worker/index.ts`, its own TS project via `src/service-worker/tsconfig.json` extending `$app/tsconfig/service-worker`) handles Web Push only. SvelteKit 3: there is no `svelte.config.js` — Kit/adapter options are passed to `sveltekit({...})` in `vite.config.ts`, and the root `tsconfig.json` extends `$app/tsconfig`.

### Data Flow

1. All reads and mutations go directly to **PocketBase** (single source of truth; a server connection is required)
2. Rune-based stores hold the in-memory state the UI renders from
3. PocketBase realtime subscriptions push remote changes into the stores
4. On resume/wake the app refetches stale data (see `+layout.svelte`)

### Svelte 5 Runes

All stores use the Svelte 5 rune system (`$state`, `$derived`, `$effect`), not legacy Svelte stores. Store files use the `.svelte.ts` extension.

### Path Aliases

Node subpath imports in `package.json` → `"imports"` (SvelteKit 3 removed `$lib` and deprecated `kit.alias`). Barrels resolve without a path; deep imports need an explicit extension (`.js` for `.ts` files):
- `#stores`, `#types`, `#utils` → the barrel `index.ts` of `src/lib/{stores,types,utils}`
- `#components/<dir>/index.js`, `#components/<dir>/<File>.svelte` → `src/lib/components/*`
- `#api/pocketbase.js` → `src/lib/api/pocketbase.ts`
- `#utils/<file>.js`, `#lib/<path>.js` → `src/lib/utils/*`, `src/lib/*`

### Key Modules

| Module | Path | Purpose |
|--------|------|---------|
| API | `src/lib/api/pocketbase.ts` | PocketBase client, collection helpers, realtime subscriptions |
| Stores | `src/lib/stores/*.svelte.ts` | Rune-based stores: auth, calendar, categories, templates, settings, routines |
| i18n | `src/lib/i18n/` | English (default, sync-loaded) and Swedish (lazy-loaded) via svelte-i18n; locale files must stay key-balanced (Python structural diff in CI-style sweeps) |
| Date Utils | `src/lib/utils/date.ts` | Timezone-aware date formatting/manipulation via date-fns + date-fns-tz |
| Recurrence | `src/lib/utils/recurrence.ts` | Recurrence rule expansion, formatting and presets |
| Search | `src/lib/utils/search.ts` | `buildSearchResults()` — matched rows → grouped, series-collapsed rows for the search modal |
| Week list | `src/lib/utils/weekList.ts` | `buildWeekListDays()` — display events → per-day rows with past/now/next status for `WeekListView` |
| Display events | `src/lib/utils/displayEvents.ts` | `buildDisplayEvents()` / `resolveOpenEndedEvents()` — raw rows → the `DisplayEvent` list views render |
| Notifications | `src/lib/utils/notifications.ts` | Web Push API, VAPID key handling |
| Backup | `src/lib/utils/backup.ts` | `summarizeBackup()` (counts for the restore confirm dialog, `null` if not a calenDHD backup), `backupFilename()`, per-device last-backup time in localStorage `calendhd.lastBackupAt` |
| Sample routines | `src/lib/utils/sampleRoutines.ts` | Hardcoded starter-pack routines used by the empty-state button on `/routines` |
| Types | `src/lib/types/index.ts` | Core types: CalendarEvent, Category, Template, RoutineTemplate, DisplayEvent, RecurrenceRule, UserSettings |

### Stores

All stores are singletons using Svelte 5 runes in `.svelte.ts` files:

| Store | Key State | Purpose |
|-------|-----------|---------|
| `auth.svelte.ts` | user, isAuthenticated | Auto-login singleton account; fetches credentials from `/api/calendhd/bootstrap` (no hardcoded password) |
| `calendar.svelte.ts` | currentDate, viewType, events, displayEvents | Calendar state, event CRUD, flexible timing cascade for routine steps; fires routine-completion celebration toast |
| `settings.svelte.ts` | settings | User preferences: default view, week start, time format, theme, accent, locale, timezone, reminders, notification sound, new-event push toggle. (The old "Focus" section — density, buffer, daily wins, streaks — was removed along with those features) |
| `categories.svelte.ts` | categories | Category CRUD with 8 default colors, reorderable |
| `templates.svelte.ts` | templates | Event template CRUD |
| `routines.svelte.ts` | routines | Routine template CRUD with active/inactive toggling |
| `weekLayout.svelte.ts` | layout | Week view grid/list choice, per device (localStorage, try/catch-guarded) |

### Components

```
src/lib/components/
├── layout/     Header, Sidebar
├── calendar/   DayView, AgendaView, WeekView, MonthView, EventBlock,
│               WeekListView, RoutineBlock, EventDetailModal, SearchModal
├── event/      EventForm, QuickAdd, RecurrencePicker (preset + "Ends: never / on date / after N" — shared by EventForm and the templates page)
├── settings/   BackupSection (Settings → Backup: download file, restore with confirm + skipped-records list)
├── ui/         Button, Input, Modal, Select, Toggle, ColorPicker, IconPicker,
│               EventIcon
└── index.ts    Barrel re-export of all subcomponents
```

**Time-blindness UX** (intentional design — keep these affordances coherent when editing):
- Day view is agenda-only (`DayView` = header + `AgendaView`; the old 24h-grid "timeline" style was removed): past/now/upcoming sections, pulsing "Now" cards with minutes-left, a highlighted next-up card with time-until, "Free for ~X" gap rows (fixed ≥20 min threshold, not a setting; tappable → new event at the gap start), collapsed "earlier today", an empty-day "Add an event" button, and a tomorrow-preview footer
- Week view: the time grid shows only the hours that matter — 07–21 by default, widened by `computeVisibleHourRange()` (`date.ts`) to fit every event and the current time, with "Show earlier/later hours" expanders; horizontal red "now" line at the current minute with auto-scroll-to-now; overlapping events split into side-by-side lanes (`computeEventLanes` in `date.ts`) so each stays tappable on narrow columns; tapping empty column space opens `/event/new?date=&time=` (30-min snap), an empty all-day cell opens `?allDay=1`. Month view deliberately keeps tap-on-cell → day view (cells are too small on phones for an "empty space" target). Opening the day view from another view must `goto('/calendar/day/<date>')` — just calling `calendar.setViewType('day')` is undone by the current route's view-type sync effect
- **Week list layout** (`WeekListView`, toggle under the week number; remembered **per device** in localStorage by `weekLayout.svelte.ts`, not in `user_settings`, so a phone can keep the list and a desktop the grid): one row per day, all-day chips then timed items, routine steps collapsed to one line with ✓ done/total (tap → that day), past dimmed, sage-ring "Now"/"Ongoing" item, today's next item shows "in X". No free-gap rows and no "+N more" — a busy day just grows. Pure logic in `buildWeekListDays()` (`utils/weekList.ts`, unit-tested)
- **Open-ended events** (start, no `end_time`; "No end time" toggle in the form): `resolveOpenEndedEvents()` in `utils/displayEvents.ts` gives them a resolved `end` = next timed event that day or end of day, and sets `is_open_ended`. Every view agrees the event is "now" until then; time labels check the flag and say "From 12:30" / "Ongoing" instead of showing the synthetic end. Local events only (an external iCal event without DTEND is zero-length by spec)
- **Display-event pipeline**: `buildDisplayEvents()` (`utils/displayEvents.ts`, unit-tested) is the pure function behind the store's `displayEvents` getter — raw rows → paused filtering → recurrence expansion → external pause filtering → sort → open-ended resolution. The `/now` screen calls it for today's window on its own so it works regardless of which week is being browsed (feedback bug in 1.10.0)
- **Clearing fields on edit**: the PocketBase SDK JSON-serialises bodies, so `undefined` keys are dropped and the server keeps the old value. The edit page and the templates page send `''` / `null` explicitly for cleared fields
- "Happening now" sage ring + pulsing badge on the active event/routine
- **Search** (header magnifier or `/` key; `n` opens quick add): `SearchModal` queries PocketBase directly via `searchEvents()` — local events (title/notes/first step) and external events (title/notes/location), each fetched as an *upcoming* half (ascending from today, recurring seeds always included) and a *past* half (descending) so near-today matches never fall off a "latest N" page. `buildSearchResults()` (`utils/search.ts`, unit-tested) shows a local recurring series at its next occurrence (last one if the series is over), collapses external series (subscription + base iCal UID, one row per series at its nearest occurrence), splits Upcoming / Earlier, and flags paused rows instead of hiding them. Tapping jumps to that day's view; paused local → edit page; paused external → resume button (they're hidden from every view)

### Routes

- `/` — Redirects to user's default calendar view
- `/now` — Right-now focus screen (current event / next-up / idle); auto-refreshes every 30s
- `/calendar/day/[[date]]`, `/calendar/week/[[date]]`, `/calendar/month/[[date]]` — Calendar views (optional date param)
- `/event/new`, `/event/[id]` — Event creation/editing (`/event/new?date=YYYY-MM-DD&time=HH:mm` or `&allDay=1` prefills from tap-to-add)
- `/routines`, `/routines/new`, `/routines/[id]` — Routine template management; empty-state offers "Add starter routines"
- `/categories`, `/templates`, `/subscriptions`, `/settings` — Management pages

### PocketBase

**Migrations** (`pocketbase/pb_migrations/`):
1. `0001_initial_schema.js` — Core collections: categories, events, templates, calendar_subscriptions, external_events, user_settings, scheduled_reminders
2. `0002_routine_templates.js` — Routine templates collection + routine fields on events
3. `0003_routine_target_end.js` — target_end_time field on routine_templates
4. `0004_adhd_features.js` — `events.first_step` (text); `user_settings.{buffer_minutes, density, daily_wins_enabled, streak_celebration_enabled}`; new `brain_dump` collection (dropped again in 0009)
5. `0005_external_event_reminders.js` — `calendar_subscriptions.{reminders_enabled, default_reminder_minutes}`; new `external_event_reminders` collection (per-event overrides keyed by subscription+ical_uid); new `external_scheduled_reminders` collection (parallel to `scheduled_reminders` for the external-event reminder pipeline)
6. `0006_scheduled_reminders_web_push.js` — adds `"web_push"` to `scheduled_reminders.delivery_method` allowed values (was masked before 1.5.4 because the cron never ran)
7. `0007_push_subscriptions.js` — new `push_subscriptions` collection (one row per device, keyed by unique Web Push endpoint); backfills the legacy `user_settings.push_subscription` blob and drops it (no compat shim — see Multi-device push below)
8. `0008_day_view_style.js` — `user_settings.day_view_style` (timeline/agenda; column still exists but the app no longer reads it — day view is always agenda)
9. `0009_remove_brain_dump.js` — drops the `brain_dump` collection (feature removed from the app)
10. `0010_prune_unused_fields.js` — drops columns nothing reads or writes: `user_settings.{reduce_animations, high_contrast, ha_device_id, notification_method, buffer_minutes, density, daily_wins_enabled, streak_celebration_enabled, day_view_style}`, `events.{image, local_id, last_synced, recurrence_parent, template}`, `templates.image`, `external_events.raw_ics`. Also removed the stale `pb_schema_import.json` manual-import path — migrations are the only schema mechanism.
11. `0011_template_default_times.js` — `templates.{default_start_time, default_end_time}` (HH:mm) so templates can carry a specific time of day
12. `0012_event_pause.js` — `events.is_paused` (bool): paused (recurring) events keep their row but are hidden from every calendar view + the TRMNL feed and skip reminders; resumable from the sidebar's "Paused events" section
13. `0013_external_event_pause.js` — new `external_event_pauses` collection: pause for external (subscribed) events, keyed by (subscription, **base** iCal UID) so it survives sync's wipe-and-replace and one row pauses a whole recurring series (occurrence uids are `<uid>::<stamp>`; `baseIcalUid()` strips the stamp — mirrored in `pb_helpers.js` and `src/lib/utils/externalEvents.ts`)
14. `0014_new_event_notifications.js` — `user_settings.notify_new_events` (bool, opt-in): push to all devices when a local event is created (see hook 025)
15. `0015_template_recurrence.js` — `templates.recurrence_rule` (json): a repeat rule applied to events created from the template (same shape as `events.recurrence_rule`)

**Hooks** (`pocketbase/pb_hooks/`):
- `005_singleton_init.pb.js` — Creates/rotates the singleton `home@calendhd.local` user on bootstrap; serves credentials at `GET /api/calendhd/bootstrap` (same-origin)
- `010_reminder_scheduler.pb.js` — Schedules reminders on event create/update
- `015_external_reminder_scheduler.pb.js` — Thin shell that delegates to pb_helpers; on `external_events` create/update writes a row to `external_scheduled_reminders` applying per-event override + subscription default; reschedules when overrides, subscription settings, or external pauses change
- `025_new_event_notification.pb.js` — On local `events` create, pushes "New event added" to all devices via `sendPushToAllDevices` (locale/time-format aware); opt-in via `user_settings.notify_new_events`; skips routine-generated (routine generator cron would spam) and paused events; external_events are excluded (sync wipe-and-replace would re-announce the feed); tested by `node pocketbase/tests/newEventNotify.test.cjs`
- `020_reminder_cron.pb.js` — Cron job to send scheduled reminders; uses `event.first_step` as push body when set
- `030_reminder_cleanup.pb.js` — Cleanup old sent reminders
- `040_notification_test.pb.js` — Test notification endpoint
- `050_subscription_sync.pb.js` — Sync external iCal feeds
- `060_routine_generator.pb.js` — Daily cron generates events from active routines; regenerates on routine create/update; cascades delete
- `070_trmnl_feed.pb.js` — Read-only JSON feed for the TRMNL e-ink dashboard plugin (`trmnl-plugin/` at repo root); optional bearer-token auth via `TRMNL_FEED_TOKEN` env var; tested by `node pocketbase/tests/trmnlFeed.test.cjs` (Node harness driving the handler with mocked PB globals)
- `080_backup.pb.js` — Backup export + restore routes (see Custom routes). Restore validates the whole file first (wrong format / newer schema → 400, nothing touched), then deletes and re-inserts the user's data in ONE `runInTransaction`; records failing field validation are skipped and reported (children of a skipped parent too), a DB error aborts everything. Sets `$app.store()` flag `calendhd.restoring` so 025 (new-event push) and 060 (per-routine regeneration) return early after `e.next()`, then runs `generateAllRoutineEvents()` once. The flag is process-global, not per-request: during the few-second restore window, writes from other devices also skip the new-event push and per-routine regeneration. Derived collections (`external_events`, `scheduled_reminders`, `external_scheduled_reminders`) are wiped but never exported; 010 reschedules reminders as events are saved and the frontend re-syncs subscriptions afterwards. `push_subscriptions` are neither exported nor touched. Tested by `node pocketbase/tests/backup.test.cjs` + live sections in `integration.live.cjs`
- `backup_helpers.js` — Pure `require()`'d module for 080 (not a hook — no `.pb.js` suffix; no PB globals, so it also runs under Node in tests): `FORMAT`/`VERSION`, exported `COLLECTIONS` in insert order, `DELETE_ORDER`, relation map, `validateBackup()`, `shapeForExport()`, `resolveRelations()`, `currentSchema()` (newest applied migration), `cleanError()` (readable PB error text). Must ship alongside hooks
- `pb_helpers.js` — Shared `require()`'d module; exports `parseJsonField()` (handles all three forms PB JSVM may return for json fields), routine helpers, external-reminder helpers, and `sendPushToAllDevices(userId, title, body, tag)` (fans out to every row in `push_subscriptions` for the user, prunes dead subscriptions when push-service returns 404/410). Must be copied to addon alongside hooks.

**Custom routes** (registered via `routerAdd` in hooks):
- `GET /api/calendhd/bootstrap` — singleton credentials (auth bootstrap)
- `GET /api/calendhd/vapid-public-key` — VAPID public key for push subscriptions
- `POST /api/calendhd/test-notification` — server-side push test (requires auth)
- `GET /api/calendhd/backup` — download a JSON backup (`format: "calendhd-backup"`, `version`, `schema` = newest migration, `exported_at`, `collections`) of the user's own records (requires auth)
- `POST /api/calendhd/restore` — replace everything with a backup file; requires auth as a `users` record (superuser → 403, since restored records are owned by the caller); returns `{ ok, counts, skipped, cleared }` (+ `warning` when the data committed but a post-commit record hook threw) or `{ ok: false, code, message }` (`restore_failed` = rolled back; `restore_uncertain` = a post-commit error the route couldn't prove committed or rolled back)
- `GET /api/calendhd/trmnl` — TRMNL dashboard feed: today + upcoming days as merge-variable-friendly JSON, plus a locale-resolved `strings` object for template chrome (`?days=1..14`, default 5; `?limit=1..50` events/day, default 10; `?icons=none` strips event icons — by default `lucide:*` icon refs are mapped to emoji via `textIcon()` in `pb_helpers.js`; requires `Authorization: Bearer`/`?token=` only when `TRMNL_FEED_TOKEN` is set)

### PocketBase JSVM gotchas (read before touching any `pb_hooks/*.pb.js`)

These have caused multiple production-breaking bugs. They're not optional knowledge:

1. **Callback scope isolation.** `cronAdd`, `routerAdd`, `onBootstrap`, and `onRecord*` callbacks run in their own goja runtimes. Module-level `var`/`const` declarations are **not** visible inside callbacks. Constants and `$os.getenv()` calls must be **inside** each callback body. Compile-time JS semantics suggest closure capture; PB JSVM does not honor that.
2. **JSON fields return byte arrays.** `record.get('<json_field>')` returns a Goja byte array, not a parsed object. Always route through `helpers.parseJsonField(record.get(...))`. The "field is `null`/`undefined`" error message is misleading — the bytes are right there but `.endpoint` etc. is undefined on a byte array.
3. **System fields aren't queryable on JS-defined collections.** PB 0.37 auto-adds `id`/`created`/`updated` SQL columns but does not expose them at the API schema layer for collections defined by JS migrations. You can't `CREATE INDEX ... ON foo (created)` and you can't `?sort=-created` from the JS SDK. Sort by user-defined fields server-side, or sort client-side after `getFullList()`.
4. **`getFullList()` perPage cap.** The JS SDK may default to `perPage=1000` in some flows but PB 0.37 enforces `MaxPerPage=500`. Pass `{ batch: 200 }` (or similar < 500) explicitly when calling `getFullList`.
5. **Every `onRecord*` handler MUST call `e.next()`.** PB chains handlers; a handler that skips `e.next()` silently stops the chain — no error, no log — so only the handlers loaded before it run. Worse, hook **file load order is filesystem-dependent** (empirically NOT reliably alphabetical: rewriting a file changed which handler won), so with `e.next()` missing everywhere exactly one arbitrary handler per (hook, collection) survives. This bit production: from 1.9.3, `025_new_event_notification` suppressed `010_reminder_scheduler` on events-create, so newly created events never got reminders scheduled (fixed in 1.10.0; verified on PB 0.39.11 and 0.40.1). Enforced twice: `node pocketbase/tests/hookChain.test.cjs` (static) and `node pocketbase/tests/integration.live.cjs` (boots the real binary and asserts BOTH events-create side effects, so suppression fails CI whichever handler survives).
6. **Migrations and backups.** A migration that makes existing data invalid (new required field, tighter select values / max length) must add a transform in the restore path for older backups; so must renaming or moving a populated field — restore silently drops fields the server doesn't know, so old backups would lose that data. Purely additive optional fields need nothing. Transforms belong in 080's insert path before `resolveRelations()` (or a helper in `backup_helpers.js`). Bump `VERSION` in `backup_helpers.js` only when the file envelope or record shaping changes.

### Service Worker

`src/service-worker/index.ts` exists only for Web Push (offline caching was removed): push notification handling with View/Dismiss actions, notification-click focus/open, and a `SKIP_WAITING` message listener. It imports `self` from `$app/service-worker`; `npm run check` type-checks it separately (`tsc -p src/service-worker`).

### Dev Proxy

`vite.config.ts` proxies `/api` and `/_` to `http://127.0.0.1:8090` (PocketBase) during development.

### Deployment Targets

- **Docker**: `docker/` — docker-compose with PocketBase + frontend + push-service + optional nginx reverse proxy
- **Home Assistant Add-on**: `ha-addon/` — Full HA add-on (see details below)
- **Push Service**: `push-service/` — Standalone Node.js web-push notification service
- **TRMNL plugin**: `trmnl-plugin/` — View-only e-ink dashboard for TRMNL devices (original + TRMNL X). trmnlp-compatible private plugin (polling strategy, Liquid templates for all four layouts) that polls the `070_trmnl_feed.pb.js` endpoint; PocketBase stays the source of truth. See `trmnl-plugin/README.md`.

### Home Assistant Add-on

The HA add-on lives in `ha-addon/calendhd/` and bundles PocketBase + frontend + push-service into a single container.

**Structure:**
```
ha-addon/calendhd/
├── config.yaml              # HA addon config (port 8090 exposed; ingress disabled — SPA absolute paths conflict with ingress token prefix)
├── Dockerfile               # Built from the REPO ROOT: frontend build stage + base image + PocketBase + hooks/migrations + push-service
├── Dockerfile.dockerignore  # Trims the repo-root build context
├── translations/en.yaml     # HA config UI translations
├── rootfs/
│   ├── run.sh               # Startup: launches PocketBase on 0.0.0.0:8090
│   ├── etc/cont-init.d/calendhd-init.sh   # Init: copies files to /config/calendhd/, sets env vars
│   ├── etc/services.d/pocketbase/          # s6-overlay service definition
│   └── opt/calendhd/pb_setup/              # Legacy schema export (unused by the app)
└── DOCS.md, CHANGELOG.md
```

**Key details:**
- **PocketBase version**: `ARG PB_VERSION=` in the Dockerfile (CI's integration job greps that line; bump manually). Base images (`node`, `hassio-addons/base`) are bumped by Dependabot
- **Architectures**: aarch64, amd64 (armv7 dropped in 1.15.0 — HA's builder actions and HA itself no longer support it)
- **Networking**: Port 8090 exposed directly; HA ingress is disabled because the SvelteKit app uses absolute paths (`goto('/calendar/...')`) that escape the dynamic ingress token prefix. Front the addon with a reverse proxy (Cloudflare Tunnel, NGINX SSL Proxy) for HTTPS.
- **Persistence**: All data stored at `/config/calendhd/` (HA config volume)
- **Options**: `log_level`, `vapid_public_key`, `vapid_private_key`, `vapid_email`, `trmnl_feed_token` (exported as `TRMNL_FEED_TOKEN` by the init script)
- **Init script** copies hooks, migrations, and frontend to the config volume on each start

**Release flow (pre-built images, since 1.15.0):** `config.yaml` has `image: "ghcr.io/bazooper-blip/calendhd"`, so HA pulls a published image instead of building on-device. `.github/workflows/addon.yml` uses HA's BuildKit builder actions (`home-assistant/builder/actions/*` — the legacy `home-assistant/builder` action is retired) to build amd64/aarch64 on native runners: PRs build only; pushes to `main` (and manual runs) publish `<version>` + `latest` per arch plus a multi-arch manifest. `skip-existing` means an unchanged `version:` builds but doesn't publish — **bump `version:` to release**. Nothing generated is committed: the Dockerfile builds the frontend and copies `pocketbase/pb_hooks`, `pocketbase/pb_migrations` and `push-service/` straight from the repo (the old `build-for-ha.sh` sync step and its "forgot to rebuild" footgun are gone). The init script (`calendhd-init.sh`) copies `/opt/calendhd/public/* → /config/calendhd/pb_public/` on every start — overwriting any hot-swapped assets — so the in-image bundle is the source of truth.

> HA sees a new version as soon as `config.yaml` lands on `main`, a few minutes before the images finish publishing; an update attempted in that window fails to pull and can simply be retried. The GHCR packages must be **public** for HA to pull them.

**Singleton-account password rotation.** On every addon start, `cont-init.d/calendhd-init.sh` ensures `/config/calendhd/.singleton-password` exists (generates 32-byte hex via openssl/urandom on first run), exposes it as `SINGLETON_PASSWORD` in the s6 container_environment, and the `005_singleton_init.pb.js` hook then `setPassword`s the singleton user to match. To force-rotate the password: stop addon → `rm /config/calendhd/.singleton-password` → start addon. Existing sessions are invalidated on next `authRefresh`.

**Multi-device push.** Each browser/device that opts in to notifications gets its own row in the `push_subscriptions` collection (keyed by the unique Web Push endpoint URL). The reminder cron + test-notification endpoint both call `sendPushToAllDevices()` from `pb_helpers.js`, which fans out to every row for the singleton user — so notifications fire on every active device, not just the most recent one. Dead subscriptions (push-service returns 404 or 410) are pruned lazily on the next send. The push-service forwards web-push's upstream `statusCode` so the cron can distinguish prune-worthy failures (gone) from transient ones (5xx). See `pb_migrations/0007_push_subscriptions.js`.

**Repo metadata:** [`repository.yaml`](repository.yaml) at the repo root marks this as an HA add-on repository. Users add `https://github.com/Bazooper-blip/calendhd` in HA → Add-on Store → Repositories.

## Testing

- **Unit tests**: Vitest in `node` environment (not jsdom)
- **Test files**: `src/lib/utils/date.test.ts`, `src/lib/utils/recurrence.test.ts`, `src/lib/utils/displayEvents.test.ts`, `src/lib/utils/externalEvents.test.ts`, `src/lib/utils/search.test.ts`, `src/lib/utils/weekList.test.ts`, `src/lib/utils/backup.test.ts`, `src/lib/utils/index.test.ts`
- **PocketBase hook tests** (plain Node, `node <file>`): `pocketbase/tests/*.test.cjs`, incl. `backup.test.cjs` (backup helpers) and `hookChain.test.cjs`; `integration.live.cjs` boots the real `pocketbase/pocketbase` binary (incl. backup export/restore)
- **No E2E suite**: there is no Playwright config or e2e tests (the former `test:e2e` script was vestigial and has been removed)
- **Code style**: Biome (`biome.json` at repo root) for `src/**/*.{ts,js}` — `npm run format` writes, `npm run format:check` verifies. `npm run lint` runs Biome + svelte-check. `.svelte` files aren't formatted by Biome yet (Svelte 5 support is partial); rely on svelte-check for those.

## Conventions

- **Tailwind CSS 4** via `@tailwindcss/vite` plugin (no PostCSS config, no `tailwind.config` file)
- **Calm color palette**: Primary sage green (`#7C9885`), secondary lavender (`#9A88B5`), accent peach (`#E8A383`); 8 soft category colors; UI avoids harsh contrasts
- **Dark mode**: CSS class strategy with theme toggle in settings. Convention: `bg-white → dark:bg-neutral-800`, `bg-neutral-50 → dark:bg-neutral-900`, `text-neutral-{700,800,900} → dark:text-neutral-{200,100,50}`, `border-neutral-{100,200} → dark:border-neutral-{800,700}`, color-tinted bgs use `dark:bg-{color}-900/{20-30}`. Bright accent buttons (`bg-primary-500`) need NO dark variant.
- **Types**: Server record types (e.g. `CalendarEvent`) extend `BaseRecord`; `DisplayEvent` is the expanded client-side shape calendar views render
- **Barrel exports**: Each `src/lib/` subdirectory has an `index.ts` re-exporting its contents
- **i18n**: All user-facing text uses `$t('key')` / `$_('key')` from svelte-i18n; keys organized hierarchically in `src/lib/i18n/locales/{en,sv}.json`. Both files MUST stay key-balanced — verify with the i18n key-balance check below the list. Avoid the `$_('key') || 'English fallback'` pattern — it masks missing translations.
- **Accessibility**: Configurable time format (12h/24h) and week start day. The `@media (prefers-reduced-motion)` query in `app.css` honors OS-level reduced-motion automatically.
- **Icons**: `@lucide/svelte` for UI icons; `EventIcon` component for emoji/icon display on events. App branding lives at `static/favicon.svg` (vector source); `static/icons/icon-{72…512}.png` and `apple-touch-icon.png` are rsvg-convert outputs from the SVG; `ha-addon/calendhd/{icon,logo}.png` (256×256) likewise.
- **Toasts**: `svelte-sonner` for toast notifications
- **UI primitives**: `bits-ui` for accessible component primitives
- **No backwards-compat layer for the singleton user.** The old hardcoded `calendhd-home-2024` password is **gone**. The bootstrap endpoint is the only way the frontend learns credentials.

i18n key-balance check (run from repo root; prints `[] []` when balanced):

```bash
python3 - <<'EOF'
import json
def keys(d, p=''):
    out = set()
    for x, v in d.items():
        path = f'{p}.{x}' if p else x
        out |= keys(v, path) if isinstance(v, dict) else {path}
    return out
e = keys(json.load(open('src/lib/i18n/locales/en.json')))
s = keys(json.load(open('src/lib/i18n/locales/sv.json')))
print(sorted(e - s), sorted(s - e))
EOF
```
