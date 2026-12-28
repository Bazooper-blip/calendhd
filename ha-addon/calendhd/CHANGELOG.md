# Changelog

## 1.17.2

- Maintenance: updated dependencies (Svelte, SvelteKit, Vite, bits-ui and others). No changes to how the app looks or behaves.

## 1.17.1

- Maintenance: updated dependencies (Svelte, SvelteKit, Vite, Biome and others) and moved the build tooling to TypeScript 7. No changes to how the app looks or behaves.

## 1.17.0

- New: backup & restore, under Settings → Backup. "Download backup" saves a file with everything you've set up — events, routines, categories, templates, subscribed calendars (and their reminder and pause choices) and your settings. Settings shows when this device last made a backup.
- Restoring a backup replaces everything currently in the calendar with what's in the file; before anything changes you see when the backup was made and how many events, routines, categories and templates it holds, and you confirm. It can't be undone, so download a backup of the current state first if you might want it back. A backup made by a newer version of calenDHD is refused (update the add-on first), and a file that isn't a calenDHD backup is rejected without touching anything. If any item can't be restored, the rest still is, and you're shown a list of what was left out.
- After a restore, subscribed calendars are fetched again, and reminders are set up again for the restored events. No "New event added" notifications are sent for the restored events.
- Notifications on your devices keep working after restoring onto the same server. If you restore onto a new server, turn notifications on again on each device — device notification registrations aren't part of the backup.
- If you reach calenDHD through your own reverse proxy, let it accept uploads of at least 32 MB and requests of a few minutes on `/api/calendhd/restore`, or larger restores fail (NGINX: `client_max_body_size 32m; proxy_read_timeout 300s;`). The bundled Docker `nginx.conf` is already set up this way.

## 1.16.3

- Fix: push notifications work again. 1.16.2 shipped web-push 4.0.0, which no longer has a default export, so the push service crashed on start ("does not provide an export named 'default'") and no reminders or test notifications could be delivered.

## 1.16.2

- Quieter logs: the add-on no longer writes an "[ext-rem] scheduled reminder" line for every reminder scheduled from a subscribed calendar, which flooded the Home Assistant log on each feed sync. Failures are still logged.

## 1.16.0

- New: week list. A list icon under the week number switches the week view to one row per day, so a busy week reads at a glance without scrolling a time grid. Each row shows all-day events, then timed events in order; a routine is one line with its progress (✓ 2/5). Past events are dimmed, the event happening now gets the sage ring with "Now" (or "Ongoing" for events with no end time), and today's next event says how long until it starts. Tapping an event opens it, tapping a routine or a day opens that day, and tapping empty space in a row adds an event on that day. "Show as grid" switches back. The choice is remembered per device, so a phone can keep the list while a desktop keeps the grid.
- Week grid: empty night hours are hidden. The grid shows 07:00–21:00 by default and widens automatically to fit any earlier or later event (and the current time), so nothing is ever cut off; "Show earlier hours" / "Show later hours" reveal the rest of the day.
- Fix: tapping a day number in the week view, or a day in the month view, now opens that day's view again (it silently stayed on the week/month view).

## 1.15.1

Maintenance release: dependency updates only, no behaviour changes.

- Home Assistant base image 21.0.8 → 21.0.9.
- Dependencies: @lucide/svelte 1.60.0.

## 1.15.0

Release-process change, no behaviour changes in the app itself.

- The add-on is now installed as a pre-built image from GitHub Container Registry (`ghcr.io/bazooper-blip/calendhd`) instead of being built on your Home Assistant device. Installs and updates are much faster, especially on an HA Green.
- **armv7 is no longer supported.** Home Assistant itself has dropped armv7 (32-bit ARM, e.g. Raspberry Pi 2/3 running 32-bit HA OS), and its add-on build tooling now only targets amd64 and aarch64. Existing armv7 installs keep running 1.14.1 but won't get this or later updates.

## 1.14.1

Maintenance release: dependency updates only, no behaviour changes.

- PocketBase 0.40.4 → 0.40.5 (the live integration suite passes 14/14 against 0.40.5).
- Dependencies: SvelteKit 3.1.0, @lucide/svelte 1.58.0, Vitest 5.0.5, svelte-check 4.7.7, @types/node 26.6.5. TypeScript stays at 6.0.3 as the primary compiler — svelte-check 4.7.7 still peer-depends on TS 5/6; TS 7 keeps running alongside as the `--tsgo` checker. Home Assistant base image (21.0.8), PocketBase JS SDK (0.28.1) and web-push (3.6.7) were already current.

## 1.14.0

- New: search. A magnifier in the header (or the `/` key) opens a search box that looks through every event ever entered or synced — titles, notes, the "first step" field and, for subscribed calendars, the location — not just the week on screen. Results are split into Upcoming (soonest first) and Earlier (most recent first). A repeating event shows up once, at its next occurrence, and a repeating event from a subscribed calendar is likewise collapsed into one row instead of one per week. Paused events are listed too, marked "Paused": tapping a paused local event opens its edit page, and a paused subscribed series gets a resume button right in the results. Tapping any other result jumps to that day.

Maintenance in this release (no behaviour changes):

- SvelteKit 2 → 3 (with adapter-static 3 → 4). The build config moved from `svelte.config.js` into `vite.config.ts`, `$app/stores` → `$app/state`, `$app/environment` → `$app/env`, the `$lib`/`$components`/`$stores`/… aliases became `#lib`/`#components`/`#stores`/… subpath imports, and the service worker became its own TypeScript project typed via `$app/service-worker`. The shipped bundle behaves the same.
- Home Assistant base image 21.0.5 → 21.0.8.
- Dependencies: Svelte 5.57.2, Vite 8.3.4, Vitest 5.0.3, @sveltejs/vite-plugin-svelte 7.3.1, @lucide/svelte 1.53.0, bits-ui 2.19.5, Biome 2.5.15, @types/node 26.6.4. The development Node floor rises to 22.17 (SvelteKit 3's minimum). TypeScript stays at 6.0.3 as the primary compiler — SvelteKit 3 and svelte-check both still peer-depend on TS 6; TS 7 keeps running alongside as the `--tsgo` checker. PocketBase (0.40.4), the PocketBase JS SDK (0.28.1) and web-push (3.6.7) were already current.

## 1.13.1

Maintenance release: dependency updates only, no behaviour changes.

- PocketBase 0.40.1 → 0.40.4 (bugfix releases: migration/logs-db deadlock fix, nested cascade-delete fix, goja and `golang.org/x/*` bumps; the live integration suite passes 14/14 against 0.40.4).
- Home Assistant base image 21.0.3 → 21.0.5 (Alpine package updates: curl, jq, xz).
- Dependencies: Vite 8.3.0, @lucide/svelte 1.47.0, bits-ui 2.19.2, PocketBase JS SDK 0.28.1, Biome 2.5.14, @types/node 26.6.1. Vitest 4 → 5 (dev-only; raises the development Node floor to 22.12). (TypeScript stays dual-pinned at 6.0.3 primary — svelte-check still can't use TS 7 as the sole compiler.)

## 1.13.0

User-feedback round: six items from a household's feedback list.

- Fixed: the "Right now" screen showed "Nothing scheduled" whenever the calendar had been paged to another week (or day/month) — it read today's events out of the calendar store, which only holds the range being browsed. It now fetches today's window on its own (refreshing every minute, on wake, and on realtime changes), and the "Mark done" button works from there even when today isn't the browsed range.
- Fixed: editing an event to *remove* its end time, repeat rule, category, colour, icon, or notes silently kept the old value — the PocketBase SDK drops `undefined` keys when serialising, so cleared fields never reached the server. The edit page now sends explicit empty values.
- New: repeat rules can end. The repeat picker in the event form gained an "Ends" control — never / on a date / after N times — so "every week for three months" is one setting. The expansion logic on both the client and the server (reminders, TRMNL feed) already honoured end dates and counts; only the UI was missing.
- New: templates can carry a repeat rule (migration 0015 adds `templates.recurrence_rule`), applied to events created from them. The templates list shows the rule ("Weekly · until 2026-12-01").
- Fixed: starting an event from a template now prefills the title with the template's name (and the template's notes) instead of leaving the title empty. Existing typed text is never overwritten.
- New: open-ended events. A "No end time" toggle in the event form saves an event with a start but no end ("meeting at 12:30, don't know how long"). Every view now agrees on what that means: the event counts as ongoing until the next timed event that day starts, or the day ends — the week grid draws it to that point with a dashed bottom edge, the agenda and Right-now screen say "From 12:30 · Ongoing" instead of a synthetic end time, and the "Free for ~X" gap rows respect it. Events saved earlier with a blank end time get the same treatment. When the toggle is off, a blank end time defaults to one hour, and moving the start time drags the end along.
- New: tap to add. In week view, tapping empty space in a day column opens the new-event form at that day and time (snapped to 30 minutes); tapping an empty all-day cell makes an all-day event. In day view, the "Free for ~X" gap rows are now tappable and open the form at the gap's start, and an empty day offers an "Add an event" button. Month view keeps tap-on-day → day view (its cells are too small on phones for a reliable "empty space" target); the two-tap path month → day → gap covers adding from there.
- The `/event/new` page accepts `?date=YYYY-MM-DD&time=HH:mm` (or `&allDay=1`) to prefill the form.
## 1.12.0

- TRMNL: finished events no longer sit directly under the NOW/NEXT hero looking like they're still ahead. The feed now marks events that have already ended (`is_past` per event, `past_count` per day; no-end events count as over one minute after start, mirroring the app's Day view), and the full/half templates move them below a dimmed, localized "Earlier today" / "Tidigare idag" divider — upcoming events stay at the top. Templates still render the old flat list against servers that predate the field.

## 1.11.0

- New: the week view shows the current week number in the corner above the hour column (e.g. "W36" / "v.36"). ISO 8601 numbering when the week starts on Monday; when the week starts on Sunday or Saturday, week 1 is the week containing Jan 1 - always matching the configured week start and locale.
- TRMNL: the feed now exposes `week_number` and a locale-formatted `week_label`, honoring `user_settings.week_starts_on` (helper mirrored in `pb_helpers.js`, covered by the Node test harness and the live PocketBase integration test).
- TRMNL full layout rearranged: upcoming days now sit in the left column and today in the right; the bottom "calenDHD" title bar is gone, replaced by a date + week number heading atop the today column, with the freed height going to the upcoming list. Portrait stacking keeps today first. Half/quadrant layouts keep their title bars (they identify the plugin in mashups), and the template still renders against older servers that don't send `week_label` - the heading just omits the week number.

## 1.10.0

- Fixed: recurring events created in calenDHD (e.g. "weekly") only ever appeared on their original date — the repeat rule was stored but never expanded anywhere, so the next week's occurrences were missing from the day/week/month views, the /now screen, and the TRMNL feed (external iCal recurrences were unaffected because sync materializes those into concrete rows). All calendar views now expand `recurrence_rule` into the visible occurrences (daily / every-other-day / weekly / biweekly / monthly / yearly, honoring interval, weekday lists, end date, and count), and the TRMNL feed does the same via a mirrored helper in `pb_helpers.js`.
- Fixed: reminders on recurring events fired only for the first occurrence (the seed row's start time). The scheduler now arms the reminder for the next upcoming occurrence, and after each send the reminder cron re-arms the following one — so a weekly event reminds you every week. Push messages also describe the upcoming occurrence's day ("today at 07:40") instead of the long-past seed date.
- Recurring tasks: the checkbox completion is per-day — completing today's occurrence doesn't mark next week's as done (a single row backs the whole series).
- Editing any occurrence opens the series (the stored event); pausing hides the whole series as before.
- Fixed (production bug since 1.9.3): **newly created events never got their reminders scheduled** — only later edits did. PocketBase chains hook handlers and requires each to call `e.next()`; the 1.9.3 new-event-notification handler ran first on events-create and silently swallowed the reminder scheduler. All 15 record hooks now call `e.next()` (verified empirically on PB 0.39.11 and 0.40.1), and `pocketbase/tests/hookChain.test.cjs` statically enforces it.
- PocketBase 0.39.11 → 0.40.1 (json/v2 internals, backup improvements, SQLite defensive mode; validated against a copy of production data: migrations, bootstrap, recurring filter, TRMNL feed, reminder scheduling, and a live cron send + weekly re-arm all pass).
- Home Assistant base image 21.0.2 → 21.0.3.
- Dependencies: Svelte 5.57.0, @lucide/svelte 1.37.0, Biome 2.5.11, @types/node 26.4.0. (TypeScript stays dual-pinned at 6.0.3 primary — svelte-check still can't use TS 7 as the sole compiler.)

- Dependencies: routine refresh across the board — Svelte 5.56.10, SvelteKit 2.70.3, Vite 8.2.2, Vitest 4.1.11, Biome 2.5.10, bits-ui 2.19.0, Lucide 1.33.0, svelte-sonner 1.2.1, and the PocketBase JS SDK 0.27.3 → 0.28.0 (purely additive — it adds a `logs.truncate()` handler for a future PocketBase release; nothing this app calls changed).
- Addon image: PocketBase 0.39.9 → 0.39.11 (bug fixes and dependency refresh only; no JSVM, hooks, or migrations API changes) and the Home Assistant base image 21.0.0 → 21.0.2.
- Fixed: `ha-addon/build-local.sh` had drifted back to PocketBase 0.39.4 while `build.yaml` and the `Dockerfile` were on 0.39.9, so local test builds shipped a different PocketBase than the released addon. All three are unified on 0.39.11 again.
- Dev tooling: TypeScript is deliberately unchanged (6.0.3 primary, 7.0.2 alongside under the `@typescript/native` alias for `svelte-check --tsgo`). TypeScript 7 still cannot be the sole in-project compiler — svelte-check rejects that setup, because TS 7 exposes no classic JS compiler API.

## 1.9.3

- Fixed: events whose icon was picked from the app's Lucide tab showed the raw reference (e.g. "lucide:pill") as literal text on TRMNL displays. The TRMNL feed now maps Lucide icons to their closest emoji (`lucide:pill` → 💊) and drops any it can't map; emoji icons pass through unchanged. New `?icons=none` feed parameter strips icons entirely for renderers without an emoji font.
- New: opt-in "Notify when events are added" toggle in Settings → Notifications (migration 0014 adds `user_settings.notify_new_events`, default off). When enabled, adding an event pushes "New event added: \<title\> · \<date/time\>" to every subscribed device — handy so the whole household sees what someone else just put on the calendar. Routine-generated and paused events stay silent, as do external (subscribed) events — calendar sync recreates those rows on every poll, so announcing them would re-notify the whole feed. Note: the device that created the event is notified too (the singleton account can't tell devices apart), which is why the toggle is off by default.

## 1.9.2

- Fixed: the "Pause this event" toggle in the external event detail modal showed on every subscribed event; it now only appears on recurring ones (occurrences of a series), matching the local event form where the toggle requires a repeat rule. Already-paused events still resume normally from the sidebar's "Paused events" list.

## 1.9.1

- New: recurring events can be paused (migration 0012 adds `events.is_paused`). A "Pause this event" toggle appears in the event form whenever a repeat rule is set; a paused event keeps everything — title, times, recurrence, reminder config — but disappears from the day/week/month views, the Right-now screen, and the TRMNL feed, and its pending reminders are cancelled (recreated on resume). Handy for vacations. Paused events are listed in a new "Paused events" sidebar section, with a one-tap resume button and a link to the event's edit page; removing an event's repeat rule also clears its pause.
- New: external (subscribed) events can be paused too, from a toggle in their detail modal. Pauses are stored in a new `external_event_pauses` collection (migration 0013) keyed by subscription + base iCal UID, so they survive the wipe-and-replace every calendar sync performs, and pausing one occurrence of a recurring series pauses the whole series. Same effects as local pauses — hidden from all views and the TRMNL feed, external reminders cancelled while paused — and they show up in the same sidebar "Paused events" list for one-tap resume.

## 1.8.2

- Dev tooling: type checking now runs on the TypeScript 7 native compiler (`svelte-check --tsgo` via svelte-check 4.7.4), roughly twice as fast. TypeScript 6 remains the primary in-project compiler as svelte-check requires; TS 7 is installed alongside it under the `@typescript/native` npm alias.
- Dev tooling: fixed the pre-existing Biome failures in `src/` (formatting drift, unorganized imports, and a few safe code fixes), so `npm run lint` passes again. No user-facing changes.

## 1.8.1

- Fixed: the version shown in the sidebar footer lagged behind the addon version (1.8.0 still displayed "v1.7.2"). The frontend build now reads the version straight from the addon's `config.yaml` instead of a separately-maintained `package.json` field, so the stamp can't drift again.

## 1.8.0

- New: templates can carry a specific time of day. A "Set specific time" toggle in the template form stores a start and stop time (migration 0011); creating an event from such a template prefills both times — you still pick the date, and a stop time past midnight lands on the next day automatically. Templates without times keep the duration-only behavior, and the template list shows the time range (e.g. 06:30–07:15) instead of a duration when times are set.
- New: clicking an event in any calendar view opens a small preview modal instead of jumping straight to the edit page — title, category, date/time, and notes at a glance, with an "Edit Event" button when you actually want to change something. External (subscribed) events keep their existing modal unchanged; routine blocks and task checkboxes behave as before.
- Dependencies: Svelte 5.56.8, SvelteKit 2.70.1, Tailwind 4.3.3, Lucide 1.27.0, Biome 2.5.5; the addon image now ships PocketBase 0.39.9.

## 1.7.4

- TRMNL: removed the minute countdowns ("NOW · 34 min left", "NEXT · in 49 min") from the dashboard — with a 15-minute polling interval they were stale most of the time. The hero cards now lean on the static event time ranges (the half-vertical layout gains the time range in its badge, where the countdown was the only time info), and NEXT keeps its day label for events on a later day. The feed no longer serves the matching `minutes_left`/`left_label`/`minutes_until`/`in_label` fields or the `left`/`in_prefix` strings. Re-paste the templates from `trmnl-plugin/src/` (or `trmnlp push`) to pick this up.

## 1.7.3

- TRMNL feed: new `strings` payload object with all static template chrome ("NOW", "All day", "No events today", …) resolved to the household's locale, so Swedish calendars render fully in Swedish on the e-ink display instead of half-English. The updated plugin templates fall back to English against older servers.
- TRMNL feed: new `?limit=` parameter (1–50, default 10) for the per-day event cap — raise it on a TRMNL X, which fits more agenda rows than the original device.
- TRMNL plugin templates reworked for the TRMNL X: agenda list heights now scale with the device's reported screen size (unchanged on the original TRMNL), the full layout stacks vertically when the X is mounted in portrait, and secondary text (times, categories, "All day", task tallies) uses the framework's gray-out style — true gray on the X's 4-bit panel, dithered on the 1-bit original. Re-paste the templates from `trmnl-plugin/src/` (or `trmnlp push`) to pick this up; a new optional *Events per day* plugin field feeds `?limit=`.

## 1.7.2

- Database cleanup: migration 0010 drops schema columns that no code has ever read or written — `user_settings.{reduce_animations, high_contrast, ha_device_id, notification_method}` (features that never shipped / pre-web-push notification design), the Focus-era columns removed from the app in 1.7.1 (`buffer_minutes`, `density`, `daily_wins_enabled`, `streak_celebration_enabled`, `day_view_style`), the offline-era `events.{local_id, last_synced}`, the never-populated `events.{image, recurrence_parent, template}` and `templates.image`, and `external_events.raw_ics`.
- Removed the outdated `pb_schema_import.json` and every instruction telling you to import it manually. It was missing four collections added since (routines, push subscriptions, external-event reminders) and importing it would have wrecked a migration-managed schema. Collections are — and always were, since migrations shipped — created automatically on addon start; first-run setup is now just "create the PocketBase superuser".
- Docs: CLAUDE.md/DOCS.md no longer describe the removed offline/Dexie layer or unshipped accessibility toggles.

## 1.7.1

- Week view: events that overlap on screen now split into side-by-side lanes instead of stacking on top of each other, so every event stays visible and individually tappable on narrow mobile columns. Short events get a minimum visual footprint in the lane math, matching how tall they're actually drawn.
- Day view is now always the agenda layout (past / now / upcoming with free-time gaps); the 24-hour-grid "timeline" style and its "Day view style" setting were removed.
- Removed the "Focus" settings section and its features: layout density (it only styled the removed timeline layout, which is why changing it appeared to do nothing), the transition-time buffer setting, the end-of-day wins banner, and routine streaks + completion celebration (the 🔥 badge and toast). The agenda's "Free for ~X" rows stay, now with a fixed 20-minute threshold instead of a setting.

## 1.7.0

- New: TRMNL e-ink dashboard support. A new read-only endpoint `GET /api/calendhd/trmnl?days=5` (hook `070_trmnl_feed.pb.js`) serves today + upcoming days as JSON shaped for TRMNL's Liquid merge variables: per-day event buckets (timed + all-day), a `/now`-style current/next event, today's task tally, and the waking-hours day-progress percentage. Times honor the household's 12h/24h and English/Swedish settings; colors resolve like the app (override → category → default). Covered by a Node test harness (`pocketbase/tests/trmnlFeed.test.cjs`, 45 checks).
- The matching TRMNL private plugin lives in `trmnl-plugin/` in the repo — Liquid templates for all four layouts (full, half-horizontal, half-vertical, quadrant; works on the original TRMNL and the TRMNL X), ready to paste into the TRMNL UI or push with `trmnlp`. See `trmnl-plugin/README.md`.
- New addon option: `trmnl_feed_token`. Optional shared token for the feed endpoint — when set, requests must send `Authorization: Bearer <token>` (or `?token=`); when empty the feed stays open, consistent with the perimeter-trust security model. Useful when punching a single-path hole through an auth proxy (e.g. a Cloudflare Access bypass rule for `/api/calendhd/trmnl` only).

## 1.6.12

- Remove the brain-dump (Tankehög) feature entirely: the page, sidebar link, and API helpers are gone, and migration 0009 drops the `brain_dump` collection (any captured thoughts are deleted with it).
- Fix uneven field widths in the event form's start/end date+time rows on iOS: Safari sizes native date/time inputs to their content, so filled and empty fields rendered at different widths. They now always fill their column at a consistent height.
- Complete the Swedish translation of the routine create/edit form: the Details/Icon/Color headers, weekday chips (Mån–Sön), the Energy and Timing step selects, the target-end-time section, and the empty-timeline hint were hardcoded English.
- Complete the Swedish translation of the template modal: duration options ("1 hour" → "1 timme" etc.) and the category dropdown, which showed the untranslated "Select an option" instead of "Ingen kategori".
- Translate the generic dropdown placeholder ("Select an option" → "Välj ett alternativ") everywhere, plus a few leftover English strings (root loading screen, icon-button labels for screen readers).

## 1.6.11

- Dependency maintenance release: bump all npm dependencies to latest (Svelte 5.56.5, SvelteKit 2.69.3, Vite 8.1.5, svelte-check 4.7.3, Biome 2.5.4) and refresh transitive dependencies in the lockfiles.
- Migrate from the deprecated `lucide-svelte` package to its renamed successor `@lucide/svelte` (same icons, same API — the old package no longer receives updates).
- PocketBase upgraded 0.39.4 → 0.39.7 in the addon image.
- Docker deployment images move from `node:20-alpine` (end-of-life April 2026) to `node:24-alpine` (current LTS).
- TypeScript stays on 6.0.3: the TypeScript 7 line (Go-based compiler) does not yet expose the JS compiler API that svelte-check depends on.
- Remove nine unused imports/locals across the frontend (found via a `noUnusedLocals` sweep); `noUnusedLocals` is now enabled in `tsconfig.json` so `npm run check` catches future ones.
- Remove the vestigial `@playwright/test` dependency and `test:e2e` script (no Playwright config or e2e tests ever existed) and the empty leftover vitest setup file from the deleted Dexie era.
- Delete orphaned one-off PocketBase scripts (`add_household_fields.cjs`, `import.cjs`) and the unused `pb_setup/import.cjs` that shipped inside the addon image.
- Slim the addon image: `npm`, `unzip`, and `wget` are no longer shipped at runtime — build tools are installed and removed within their own build step (`apk --virtual`), the PocketBase download uses the base image's `curl`, and the npm cache is cleaned. Saves roughly 12–18 MiB per architecture with no runtime change.

## 1.6.10

- Fix the real cause of "week view is empty until you press Today", which reproduced on desktop too and was worst on Sundays: on app start, events were fetched in parallel with user settings, so the week range was computed with the default Sunday-start week before the saved Monday-start setting arrived. The grid then displayed the Monday-start week while the loaded data covered the Sunday-start one — on a Sunday those two ranges overlap on a single day, so the displayed week rendered (near-)empty, and nothing ever refetched. Events now load after settings, and changing the week-start setting triggers a refetch.
- Harden the 1.6.9 resume-refresh fix, which could still miss on iOS. The old logic only refetched if the browser had delivered the "app was hidden" event first — iOS often freezes a PWA without firing it, so reopening did nothing until you pressed "Today". Refresh now keys off "how long ago did events last load successfully" instead, checked on every wake signal (visibility, pageshow, focus, connectivity) with no dependence on the hidden event ever firing.
- Failed event fetches now retry with backoff (2s/4s/8s). Right after iOS wakes an app, the first request regularly fires before the network is ready and no `online` event follows; previously that failure was silently swallowed and the calendar sat empty until manual navigation.
- A once-a-minute watchdog refetches when data is >5 minutes stale (or the day changed) even if iOS delivers no lifecycle event at all — this also keeps an always-open display fresh and rolls it to the new day at midnight, even if the realtime connection silently died.
- The sidebar now shows the frontend build version (e.g. "v1.6.10") so you can check which bundle a device is actually running, independent of what the HA addon page claims — useful when an update didn't reach a device.
- Monday is now the default first day of the week (fresh installs and the moment before settings load). A saved week-start choice always wins, so instances explicitly set to Sunday or Saturday keep it. Relative date labels ("this week" → weekday name) now also follow the configured week start instead of assuming Sunday.

## 1.6.9

- Fix stale/empty calendar after reopening the app (worst on iOS PWA): iOS freezes a backgrounded PWA and resumes it as-is instead of reloading, but the app only fetched events once per launch — so events created while it was suspended (e.g. each day's routine events, generated server-side overnight) never appeared until you pressed "Today". The app now refetches events whenever it returns to the foreground after more than 30 seconds (or after a day change). If the calendar day rolled over while you were away and you had been viewing "today", the view follows along to the new day instead of waking up on yesterday's dates; a deliberately chosen other week/day is kept and just refreshed. The app also refetches when the browser regains connectivity, covering a first fetch that failed because the network wasn't up yet right after resume.

## 1.6.8

- Month view: event chips on narrow screens now lead with the title instead of a time prefix that truncated titles to a couple of characters ("10:00 Si" → "Simning"); the time still shows on wider screens.
- Readability: event/routine chips (month view and the all-day rows in day/week/agenda views) now pick dark or light text based on the chip's background color via the existing contrast helper, instead of always-white text — fixes washed-out chips in light mode and improves dark mode too.
- The quick-add floating button is hidden on the month view, where it covered the last row of the grid (worst on phones); the header add button and the `N` shortcut still work there.
- Agenda view: an event's end time now sits right next to its title ("Simning – 12:00") instead of floating at the far edge of the row, visually detached on wide screens.
- Agenda view: today's list ends with a subtle "Tomorrow: <first event> <time>" preview to soften the day boundary (day view now loads one extra day of events to feed it). Only shown when viewing today and tomorrow has events.
- A one-time toast points out the `N` quick-add keyboard shortcut on first visit (fine-pointer devices only) — the shortcut was previously only discoverable inside the quick-add modal itself.
- Repo hygiene: `EventBlock.svelte` contained a stray cp1252-encoded dash (invalid UTF-8) in a comment, which Vite 8.1.4's rolldown refuses to load (`stream did not contain valid UTF-8`); replaced with ASCII.

## 1.6.7

- Fix week view (and day timeline) never auto-scrolling to the current time: the app shell had no bounded height, so the time grid's own scrollbar never activated and the view always opened at 00:00. The shell is now viewport-height with `<main>` as the scroll container; the week view opens centered on the red "now" line. The quick-add FAB's hide-on-scroll was updated to listen to inner scroll containers accordingly.
- Fix mixed-language dates in a non-English UI (e.g. "Friday" / "July 2026" headers while everything else was Swedish). The date-fns locale/timezone now lives in reactive state, so date strings rendered before user settings finish loading re-render in the right language instead of sticking in English.
- Localize the remaining hardcoded English strings: relative sync times on the Subscriptions page ("18 minutes ago" → "18 minuter sedan", now via date-fns `formatDistanceToNow` with the app locale), the month view's "+N more" overflow chip ("+N till"), and the Settings Time Zone section.
- Update frontend dependencies: Vite 8.1.0 → 8.1.4 — this also fixes the dev server being completely broken under 8.1.0 (its import-analysis mangled the PocketBase client's `CollectionService.import()` method into invalid JS, so every page 500'd in dev; production builds were unaffected). Also SvelteKit 2.67 → 2.69, vite-plugin-svelte 7.2, Biome 2.5.3, Tailwind 4.3.2, svelte-check 4.7.2, Vitest 4.1.10, @types/node 26.1.1. TypeScript intentionally stays on 6.0.3: TypeScript 7 (the native port) does not expose the JS compiler API (`ts.sys`) that svelte-check depends on.
- Type-check (0 errors), 77 unit tests, production build, and headless-browser end-to-end verification (13 assertions across week/day/month/settings/subscriptions/quick-add) all green.

## 1.6.6

- Removed the offline / local-first layer. The app is now strictly server-first: it reads and writes directly to PocketBase (the single source of truth) instead of caching everything in the browser (IndexedDB/Dexie) and syncing in the background. This removes a large amount of sync complexity that added little value for an always-online server. A connection to your calenDHD server is now required.
- The service worker now exists only for push notifications — offline asset caching and the "You're offline" status banner were removed. Push notifications and realtime updates are unchanged.

## 1.6.5

- Maintenance / dependency-bump release.
- Bump bundled PocketBase 0.39.2 → 0.39.4 (OAuth2 code→token exchange no longer requires `redirectURL`; sort by the first implicit presentable relation field; goja + `golang.org/x/*` refresh). No JSVM/hooks/migrations API changes.
- Bump the HA add-on base image from `ghcr.io/hassio-addons/base:16.3.2` to `21.0.0` (Alpine 3.24). No documented breaking changes.
- Update all frontend dependencies to latest, including the major `@types/node` 25 → 26. Also SvelteKit 2.63 → 2.67, Svelte 5.56.3 → 5.56.4, Vite 8.0 → 8.1, Vitest 4.1.8 → 4.1.9, Biome 2.4 → 2.5, Playwright 1.60 → 1.61, svelte-check 4.6 → 4.7, Tailwind 4.3.1, dexie 4.4.4. Type-check (0 errors), 109 unit tests, and the production build all green.

## 1.6.4

- Reminder notifications now include the event's date. Previously the push body was just `<title> at HH:mm`, so a reminder sent a day or more ahead could be misread as the event happening right then. It now reads `<title> today at HH:mm`, `<title> tomorrow at HH:mm`, or `<title> on Tue, Jun 16 at HH:mm` for events further out. Applies to both internal and external (iCal) event reminders.

## 1.6.3

- Fix recurring subscription (iCal/ICS) events. The feed parser in `050_subscription_sync.pb.js` ignored `RRULE` entirely, so every recurring external event was stored as a single instance on its `DTSTART` and never repeated. A new tested `expandRecurrence()` helper in `pb_helpers.js` expands `RRULE` (DAILY/WEEKLY/MONTHLY/YEARLY with INTERVAL, BYDAY including nth forms like `-1SU`, BYMONTH, BYMONTHDAY, COUNT, UNTIL) into concrete occurrences within the sync window -- for both the manual `POST /sync` endpoint and the 15-minute cron.
- Fix recurring events landing on the wrong weekday. Some feeds emit a `DTSTART` whose weekday disagrees with the rule's `BYDAY` -- a biweekly Friday event arriving with `DTSTART` on Saturday. Calendars honor `BYDAY`, so the parser now snaps a mismatched `DTSTART` onto the `BYDAY` weekday within its own week; occurrences land on the correct day and preserve the intended cadence.
- Each recurrence instance now gets a unique per-occurrence UID (`uid::<stamp>`) so the external-reminder scheduler (keyed by subscription+uid, which deletes prior rows per key on each write) tracks every occurrence independently instead of collapsing the whole series onto a single reminder. Note: any pre-existing reminder override set on a recurring external event (keyed by the old bare UID) becomes inert and should be re-set.
- Also fixes recurring events whose `DTSTART` predates the 1-year-back sync window (e.g. annual birthdays/holidays) being dropped entirely; their in-window occurrences now appear.

## 1.6.2

- Bump bundled PocketBase from 0.38.1 -> 0.39.2 (adds cron panic-recovery so a single failing reminder job no longer terminates the server; SQL console; SQLite 3.53.2). No JSVM/hooks/migrations API changes. Also unified the previously-drifted PB_VERSION across build.yaml, Dockerfile, and build-local.sh.
- Update all frontend dependencies to latest, including the PocketBase JS client 0.26 -> 0.27 (additive only). Svelte, SvelteKit, Vite, Vitest, Tailwind, bits-ui, date-fns, dexie, biome, TypeScript and tooling all refreshed. Type-check, unit tests (109), and production build all green.

## 1.6.0

- Add Agenda day-view layout. Settings â†’ Calendar â†’ Day view style lets users switch from the existing 24-hour timeline to a chronological list with three sections: **Earlier today** (collapsible, dimmed), **Now** (big card with "X min left"), and **Upcoming** (with "Free for ~30 min" gap hints between events; first item gets a "Next Â· in Y min" card). Default stays `timeline` so existing setups are unchanged.
- Dim past events/routine groups to 55% opacity across both layouts so the eye lands on what's ahead, not what's done. Orthogonal to the existing completed-strikethrough.
- Migration 0008 adds `user_settings.day_view_style`.

## 1.5.7

- Fix external-event reminders silently never firing for same-day events. After a subscription sync, the `calendar_subscriptions` update hook calls `rescheduleExternalRemindersForSubscription`, which deletes every unsent reminder for the subscription and then re-queries `external_events WHERE start_time >= {:now}` to recreate them. The `:now` parameter came from `new Date().toISOString()` (T separator) but PocketBase stores `start_time` with a space separator â€” same lexical-compare class of bug as 1.5.5, in a different code path. Position 10 has `' '` (0x20) < `'T'` (0x54), so any same-day event's `start_time` always compared LESS than `:now` and got filtered out. The freshly-created reminder rows were therefore deleted by step 1 and never recreated by step 2; the cron had nothing to fire. (Future-day events were unaffected because their date prefix differs.) Symmetric audit of `pb_helpers.js`: two routine-generator queries (`deleteRoutineEventsForDate`, `generateEventsForRoutine`'s existence check) had the same bug and would have caused routine-event duplication; both fixed in the same pass.
- Add `pbDateFilter()` helper in `pb_helpers.js` so future code that compares datetime parameters against PB columns can't reintroduce this mismatch. `record.set()` writes are unaffected â€” PB normalizes T â†’ space on save.

## 1.5.6

- Fix internal-event reminders re-firing every minute and never visibly notifying. The `scheduled_reminders.delivery_method` select field (defined in migration 0001) accepted only `["ha_companion","ntfy","browser"]`, but the cron writes `"web_push"`. Saves were rejected, `sent_at` never got written, the row stayed due, and the cron re-fired it on every tick. Browsers dedupe Web Push by `tag`, so the repeated same-tag pushes silently replaced each other instead of re-alerting â€” net effect was zero visible notifications for events created via the calendar (subscription/external reminders were unaffected because migration 0005 already added `"web_push"` to its parallel collection). Migration 0006 brings `scheduled_reminders` into line.
- Harden `020_reminder_cron.pb.js`: a thrown error from the internal `findAllRecords` query no longer early-returns from the whole cron callback, which was silently skipping the external reminder block. Both `findAllRecords` failures now log instead of being swallowed.

## 1.5.5

- Fix reminders all firing at once at midnight UTC (â‰ˆ 02:00 local) instead of at their scheduled times. The reminder cron compared `scheduled_for` against `Date.toISOString()` (which uses a `T` separator) but PocketBase stores datetimes with a space separator. SQL `<=` is a lexical compare and `' '` (32) < `'T'` (84), so every "today" row became lexically due the moment UTC ticked over to the new day. Now the cron passes the comparison value in PB's storage format.

## 1.5.4

- Fix push notifications never firing in real usage. Two PB 0.37 API mismatches were silently breaking the reminder pipeline:
  - All `onRecordAfter*` hooks were registered with `(collectionName, handler)` instead of the required `(handler, ...tags)` â€” none of the per-record event hooks were actually firing, so `scheduled_reminders` rows were never written on event create/update.
  - `$dbx.newExp` was renamed to `$dbx.exp` in PB 0.37; the reminder cron silently swallowed the resulting `TypeError`, so even pre-existing scheduled rows would never be sent.
- Bump bundled PocketBase from 0.37.3 â†’ 0.37.5.

## 1.5.1

- Fix week view grid misalignment on phone/tablet â€” day headers now align with the time grid columns instead of stretching across the time-label gutter.

## 1.5.0

- Add reminders for external (subscription) events: per-subscription default lead-time, per-event override (custom minutes / off), survives re-sync.

## [1.4.5] - 2026-04-29

### Added

- **External-event detail modal**: subscription-fed events (iCal feeds) are now clickable across day, week, and month views and open a read-only modal showing source calendar, date/time, location, and description. Previously they were rendered but silently inert. Editing remains disabled â€” the source calendar is still the only writer.

## [1.4.4] - 2026-04-27

### Added â€” branding / icons

Replaces the broken text-as-PNG `favicon.png` and the `icon.png.txt` / `logo.png.txt` placeholder files with the real "Today's Focus" calenDHD artwork.

- **`static/favicon.svg`**: vector source. Used as the primary browser favicon (modern browsers prefer SVG, scales to any size).
- **`static/favicon.ico`**: legacy fallback (16Ã—16 + 32Ã—32 multi-resolution).
- **`static/favicon.png`**: 32Ã—32 PNG fallback for the few clients that don't support SVG/ICO.
- **`static/icons/icon-{72,96,128,144,152,180,192,384,512}.png`**: PWA icon set, all rendered from the SVG via rsvg-convert.
- **`static/icons/apple-touch-icon.png`** (180Ã—180): iOS home-screen icon; sized correctly so iOS doesn't rescale.
- **`static/icons/maskable-512.png`**: Android adaptive-icon variant. The artwork sits inside the 80% safe zone, so OS-applied circle/squircle masks won't crop the brand mark.
- **`static/icons/shortcut-add.png`**, **`shortcut-today.png`**: PWA app-shortcut icons (referenced by manifest's "shortcuts" array).
- **`ha-addon/calendhd/icon.png`** and **`logo.png`** (256Ã—256): used by Home Assistant's add-on store list and detail page. Replaces the `*.txt` placeholders.

### Changed

- `src/app.html`: now declares the SVG favicon as primary (`<link rel="icon" type="image/svg+xml">`) with PNG and ICO marked `rel="alternate icon"`. Apple touch icon link now carries the `sizes="180x180"` attribute iOS expects.
- `static/manifest.json`: SVG icon entry added at the top of the `icons` array with `"sizes": "any"` so PWA installers prefer it where supported.

## [1.4.3] - 2026-04-27

Frontend rebuild release â€” bundles all 1.3.x and 1.4.x source changes into the addon image. Earlier 1.4.x version bumps shipped without re-running `build-for-ha.sh`, so the addon was running a stale `_app/` bundle.

## [1.4.2] - 2026-04-27

### Fixed

- **Brain-dump page 400 on load**: the JS SDK call `getFullList({ sort: '-created' })` produced `perPage=1000&sort=-created` â€” both legs of which can fail in PB 0.37 (perPage exceeds MaxPerPage=500 in some SDK paths; `sort=-created` is rejected when the brain_dump collection's auto-managed system fields aren't exposed at the API schema layer). Replaced with `getFullList({ batch: 200 })` and a client-side `localeCompare`-on-`created` sort. Volume is small for a single-household app, so post-fetch sort is fine.

## [1.4.1] - 2026-04-27

### Fixed

- **`SINGLETON_EMAIL is not defined` on bootstrap**: `005_singleton_init.pb.js` declared its constants at module scope, but PB JSVM runs `onBootstrap` and `routerAdd` callbacks in an isolated goja runtime where module-level `const`s aren't visible. Same gotcha that bit `PUSH_SERVICE_URL` in 1.1.2. Constants moved inside each callback. Singleton-account creation no longer fails on first start.
- **Migration 0004 SQL error: `no such column: created`**: dropped the secondary `idx_brain_dump_user_created` index. PocketBase's auto-managed `created` system field isn't available as a SQL column at index-creation time. The remaining `idx_brain_dump_user` index is sufficient â€” list-by-created is JS-sorted in `getBrainDumps()` and brain-dump volume is small for a single household.

PocketBase rolls failed migrations back in their entirety, so deployments stuck on 1.4.0 will retry the fixed 0004 cleanly on next start. No data loss.

## [1.4.0] - 2026-04-27

Eight new ADHD-focused capabilities, organised into eight commits in the repo for individual reviewability.

### Added â€” schema (migration `0004_adhd_features.js`)

- `events.first_step` (text, optional) â€” captures the smallest concrete next action for a task.
- `user_settings.buffer_minutes` (number, default 10) â€” tight-transition threshold.
- `user_settings.density` (compact / comfortable / spacious, default comfortable).
- `user_settings.daily_wins_enabled` (bool, default true).
- `user_settings.streak_celebration_enabled` (bool, default true).
- New `brain_dump` collection (id, user, title, notes, created, updated) for quick thought capture.

### Added â€” UX

- **First-step extraction** â€” when an event is marked as a task, EventForm prompts for "what's the first physical action". Reminder push notifications now use the first-step text as the body, so reminders show the concrete action ("Open the laptop") instead of the abstract title ("Write report").
- **Buffer-time pill** â€” DayView shows an amber "X min transition" pill in any gap shorter than `buffer_minutes` between two consecutive events. Visual-only; nothing is auto-rescheduled.
- **/now route** â€” full-screen focus view with three states: "happening now" (current event, time-left pill, mark-done quick action), "up next" (time-until pill on the next event), and "nothing scheduled" idle state. Auto-refreshes every 30 s.
- **Daily wins banner** â€” gentle end-of-day affirmation at the top of the day view after 21:00, summarising completions, focus time, and fully-completed routines. Per-day localStorage dismissal.
- **Brain dump screen** at `/brain-dump` â€” single-input quick capture into a dedicated collection. Per-item "Schedule" (pre-fills `/event/new` via query string) and "Delete". For ideas you don't want to lose but don't want to schedule yet.
- **Sample-routine starter pack** â€” empty `/routines` page now offers an "Add starter routines" button that creates three calm starting points (morning, evening wind-down, weekly admin) with sensible energy levels and timing modes.
- **Density toggle** in Settings â†’ Appearance (compact / comfortable / spacious). Currently propagates as `compact={true}` to event/routine blocks; spacious is a future polish.
- **Routine streak counter + completion celebration** â€” small "ðŸ”¥ N" pill on routine blocks when there's a current streak (consecutive past days where every step of that routine was completed). One-shot âœ¨ toast when toggling a step completes today's last open step in a routine. Both gated by `streak_celebration_enabled`.

### Other settings

- Settings page now exposes the new `density`, `buffer_minutes`, `daily_wins_enabled`, and `streak_celebration_enabled` controls.

### i18n

- 49 new keys added across the eight phases. en.json / sv.json verified balanced at 314 keys each, full Swedish coverage (no `||` fallbacks).

## [1.3.2] - 2026-04-27

### Fixed â€” dark-mode coverage

Dark mode previously rendered correctly only in Settings, Subscriptions, and Routines. The remaining views shipped with light-only Tailwind classes and looked broken on a dark theme. Audit + fix:

- **Day / Week / Month views**: all hour gridlines, day headers, hour labels, weekday headers, "non-current-month" cells, and "+N more" indicators now have `dark:` variants. Current-time indicator (red) intentionally left unchanged â€” it's a signal color that reads on both themes.
- **Event form** (`/event/new`, `/event/[id]`) â€” was completely white. All field labels, hints, reminder rows, and the description textarea now have dark variants.
- **Categories and Templates** pages: list cards, empty states, modal labels and helpers â€” all dark-aware now.
- **QuickAdd modal**: date/time/duration labels, duration-segmented control, task toggle, and tip text. The FAB and primary action buttons keep their bright `bg-primary-500` (legible on either theme).
- **ColorPicker primitive**: the selected-state ring used `ring-neutral-800` which was invisible against the dark surface; now flips to `ring-neutral-100` in dark mode with a matching offset so the checkmark stays readable.

Convention used (extracted from existing dark-aware files): `bg-white â†’ dark:bg-neutral-800`, `text-neutral-{700,800,900} â†’ dark:text-neutral-{200,100,50}`, `border-neutral-{100,200} â†’ dark:border-neutral-{800,700}`, color-tinted backgrounds use `dark:bg-{color}-900/{20-30}` for subtle washes. The UI primitives (`<Input>`, `<Select>`, `<Modal>`, `<Toggle>`) were already dark-aware â€” verified, no changes needed.

## [1.3.1] - 2026-04-27

### Fixed â€” Swedish translation coverage

Audited every `.svelte` file under `src/lib/components/` and `src/routes/` for hardcoded English strings that bypassed i18n. Locale files were already key-balanced (each ~265 entries), so the gaps were components, not translations:

- **Quick-add modal** (FAB + form): modal title, input placeholder, day/time/duration labels, task-toggle button, footer buttons, "press N anywhere" tip, FAB aria-label, success/failure toasts.
- **Event block "Now" badge**: routed through new `event.now` key.
- **Event block "All day" label**: routed through existing `time.allDay` key.
- **Event block checkbox aria-label**: new `event.markComplete` / `event.markIncomplete` keys.
- **Day-progress label**: routed through existing `progress.dayProgress` key.
- **Offline indicator**: "Back online", "You're offline", "Changes will sync when connected", "Dismiss" â€” all routed through existing `status.*` keys.
- **Icon picker**: "No emojis found", "Loading iconsâ€¦", "No icons found" â€” new `iconPicker.*` keys.
- **Settings page**: removed five `$_('key') || 'English fallback'` patterns that masked perfectly-good Swedish translations; added proper failure-message keys for catch-block toasts (was reusing success-message keys).

13 new keys added to both `en.json` and `sv.json`; both files now sit at 270 keys with zero key drift verified.

## [1.3.0] - 2026-04-27

### Added â€” time-blindness UX

- **"Happening now" highlight**: events and routine blocks whose time range contains the current minute get a sage-green ring and a small pulsing "Now" badge in the title row. Visually answers "what should I be doing right now" at a glance.
- **"Next: â€¦" pill** in the day-view header: shows the upcoming event's icon, truncated title, and time-until ("in 23 min", "in 1h 15m", "tomorrow") when viewing today. Updates as `now` ticks each minute.

The horizontal "now" line on the timeline and auto-scroll-to-current-time on mount were already present; this release builds on those primitives by extending the same `now` rune into the EventBlock / RoutineBlock children.

## [1.2.0] - 2026-04-27

### Security

- Removed the hardcoded singleton-account password from the frontend bundle. The addon init script now generates a per-deployment random password at `/config/calendhd/.singleton-password` (mode 600) and exposes it via the `SINGLETON_PASSWORD` env var. A new `005_singleton_init.pb.js` hook creates the singleton user on bootstrap and rotates its stored password to match. The frontend fetches credentials from a same-origin `GET /api/calendhd/bootstrap` endpoint at login. Documented the perimeter-trust security model in `DOCS.md` and `CLAUDE.md`.

### Fixed

- `event.reminders` (json field) was not being decoded properly in `010_reminder_scheduler.pb.js`, mirroring the push-subscription bug fixed in 1.1.2. Reminders may have been silently dropped when scheduling. Both create and update paths now route through the shared `parseJsonField()` helper.

### Changed

- Renamed `routine_helpers.js` â†’ `pb_helpers.js` and exported `parseJsonField` for use across all hooks. The helper handles all three forms PB JSVM may return for json fields (string, plain object, byte array).

### Tooling

- Added Biome 2.4 for formatting and linting `src/**/*.{ts,js}`. New scripts: `npm run format`, `npm run format:check`, and `npm run lint` now runs Biome + svelte-check. `.svelte` files are not formatted by Biome (partial Svelte 5 support upstream); svelte-check still owns Svelte type/style validation.

## [1.1.3] - 2026-04-27

### Documentation

- Removed stale references to "Household sharing", HA sidebar/ingress, and an in-app sign-up flow â€” none of which exist. The app is intentionally a single-household calendar with auto-login as `home@calendhd.local`.
- Added Cloudflare Tunnel / NGINX SSL Proxy guidance for HTTPS / remote access (the addon serves plain HTTP on port 8090).
- Clarified that the frontend is baked into the Docker image and copied to `/config/calendhd/pb_public/` on first run; manual file copy is only needed for hot-swapping a newer build.
- Removed the Apple Sign-in / OAuth provider sections from user docs and the corresponding `APPLE_*` env vars from `.env.example` â€” the app's auto-login flow never exercised any external provider.
- Added a note that contributors building the addon manually must run `./build-for-ha.sh` first to populate the pre-built frontend the Dockerfile expects.

## [1.1.2] - 2026-04-26

### Fixed

- Push notifications now actually deliver. The reminder cron and `/api/calendhd/test-notification` route both read `user_settings.push_subscription` directly from `record.get(...)`, but PB JSVM returns `json` fields as byte arrays, not parsed objects â€” so `subscription.endpoint` was always `undefined` and the server returned `400 Invalid push subscription`. Both hooks now decode via the shared `parseJsonField()` helper in `routine_helpers.js`.

## [1.1.1] - 2026-04-26

### Fixed

- Push-service is now actually started by s6-overlay. Previously the Dockerfile installed `node /opt/push-service/index.js` but no service definition existed, so PocketBase hooks calling `http://localhost:3001` got `connection refused`. Added `rootfs/etc/services.d/push-service/{run,finish}` and finish-script lets the addon keep running if push-service crashes (PocketBase must stay up).

## [1.1.0] - 2026-04-26

### Changed

- Upgraded bundled PocketBase to 0.37.3 (new admin UI, SQLite 3.53.0)
- Disabled HA ingress / sidebar panel â€” the SPA's absolute-path routing escaped the dynamic ingress token prefix; expose the addon on port 8090 via Cloudflare Tunnel or a reverse proxy instead

### Fixed

- s6 service scripts (`run`, `finish`, `cont-init.d/calendhd-init.sh`, `run.sh`) marked executable; init no longer fails with `Permission denied`
- `PUSH_SERVICE_URL is not defined` ReferenceError in reminder cron and notification-test routes (moved env-var lookup inside callbacks; PocketBase JSVM isolates callback scope)
- Frontend assets are no longer silently gitignored when building the addon

### Added

- Repo-root `repository.yaml` so the GitHub repo is recognised as an HA add-on store directly
- `build-for-ha.sh` script for Linux/macOS builds

## [1.0.0] - 2025-01-26

### Added

- Initial release of calenDHD for Home Assistant
- PocketBase backend with SQLite database
- Day, Week, Month calendar views
- Event creation with templates
- Categories with color coding
- Household sharing
- Recurring events (daily, weekly, monthly, yearly)
- Reminder system
- iCal/ICS subscription support with recurring event expansion
- Offline-first PWA support
- ADHD-friendly calm design
- Accessibility options (reduce animations, high contrast)
- Multi-language support (English, Swedish)
- Timezone support
- Email/password authentication
