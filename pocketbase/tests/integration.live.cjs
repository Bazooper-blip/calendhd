// Live integration test: boots a REAL PocketBase binary on a fresh data dir
// with the repo's hooks + migrations and asserts observable end-to-end
// behavior through the HTTP API.
//
// This exists because the mocked Node harnesses cannot see the class of
// regression that only appears inside PocketBase itself: hook-chain
// suppression (a handler skipping e.next() silently swallowed the reminder
// scheduler in production, 1.9.3–1.9.4), JSVM json-field representations,
// filter-language quirks, and migration breakage on fresh installs.
//
//   Run:  node pocketbase/tests/integration.live.cjs
//
// Env:
//   PB_BIN    path to the pocketbase binary (default: pocketbase/pocketbase)
//   PB_HOOKS  hooks dir (default: pocketbase/pb_hooks) — CI red-tests use a
//             mutated copy to prove regressions are detected
//   PB_PORT   port to serve on (default: 18099)
//
// The server runs on a temp COPY of PB_HOOKS plus one test-only hook
// (THROW_HOOK below) that throws after commit for one magic event title, so
// the restore route's "committed, but a post-commit hook failed" path is
// exercised without touching production hooks.

const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PB_BIN = process.env.PB_BIN || path.join(ROOT, 'pocketbase', 'pocketbase');
const PB_HOOKS = process.env.PB_HOOKS || path.join(ROOT, 'pocketbase', 'pb_hooks');
const PB_MIGRATIONS = path.join(ROOT, 'pocketbase', 'pb_migrations');
const PORT = parseInt(process.env.PB_PORT || '18099', 10);
const BASE = `http://127.0.0.1:${PORT}`;

let failures = 0;
let passed = 0;
function check(name, cond, detail) {
	if (cond) {
		passed++;
		console.log('ok: ' + name);
	} else {
		failures++;
		console.error('FAIL: ' + name + (detail ? '  -> ' + detail : ''));
	}
}

// Test-only hook: e.next() first (so the chain stays intact), then throw for
// one magic title. Only the restore scenario 6 file contains that title.
const THROW_TITLE = 'IT throw after commit';
const THROW_HOOK = `onRecordAfterCreateSuccess((e) => {
    e.next();
    if (e.record.get("title") === ${JSON.stringify(THROW_TITLE)}) {
        throw new Error("IT forced post-commit hook failure");
    }
}, "events");
`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, p, { token, body } = {}) {
	const res = await fetch(BASE + p, {
		method,
		headers: {
			...(token ? { Authorization: token } : {}),
			...(body ? { 'Content-Type': 'application/json' } : {})
		},
		body: body ? JSON.stringify(body) : undefined
	});
	let json = null;
	try {
		json = await res.json();
	} catch {
		/* non-JSON response */
	}
	return { status: res.status, json, headers: res.headers };
}

function pbDate(d) {
	return d.toISOString().replace('T', ' ');
}

async function main() {
	if (!fs.existsSync(PB_BIN)) {
		console.error(`FAIL: PocketBase binary not found at ${PB_BIN} (set PB_BIN)`);
		process.exit(1);
	}

	const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'calendhd-pb-it-'));
	const logPath = path.join(dataDir, 'pb.log');
	const hooksDir = path.join(dataDir, 'hooks');
	fs.cpSync(PB_HOOKS, hooksDir, { recursive: true });
	fs.writeFileSync(path.join(hooksDir, '999_it_throw_after_commit.pb.js'), THROW_HOOK);
	const logFd = fs.openSync(logPath, 'w');
	const child = spawn(
		PB_BIN,
		['serve', `--http=127.0.0.1:${PORT}`, `--dir=${dataDir}`, `--hooksDir=${hooksDir}`, `--migrationsDir=${PB_MIGRATIONS}`],
		{ stdio: ['ignore', logFd, logFd] }
	);
	const cleanup = () => {
		try {
			child.kill('SIGTERM');
		} catch {
			/* already gone */
		}
	};
	process.on('exit', cleanup);

	try {
		// ---- fresh install boots: migrations apply, server healthy ----------
		let healthy = false;
		for (let i = 0; i < 60; i++) {
			try {
				const r = await api('GET', '/api/health');
				if (r.status === 200) {
					healthy = true;
					break;
				}
			} catch {
				/* not up yet */
			}
			if (child.exitCode !== null) break;
			await sleep(500);
		}
		check('fresh install: server becomes healthy', healthy);
		if (!healthy) {
			console.error('--- pb.log tail ---\n' + fs.readFileSync(logPath, 'utf8').split('\n').slice(-30).join('\n'));
			process.exit(1);
		}

		// ---- singleton bootstrap creates the home account -------------------
		const boot = await api('GET', '/api/calendhd/bootstrap');
		check('bootstrap: serves credentials', boot.status === 200 && !!boot.json?.email && !!boot.json?.password, JSON.stringify(boot.json));

		const auth = await api('POST', '/api/collections/users/auth-with-password', {
			body: { identity: boot.json.email, password: boot.json.password }
		});
		check('auth: singleton login works', auth.status === 200 && !!auth.json?.token, JSON.stringify(auth.json).slice(0, 200));
		const token = auth.json.token;
		const userId = auth.json.record.id;

		// Opt in to new-event notifications so the 025 hook takes its full
		// path — its log line is asserted below as the observable proof that
		// the hook ran (no push service is running, so nothing is sent).
		const settings = await api('POST', '/api/collections/user_settings/records', {
			token,
			body: { user: userId, notify_new_events: true, time_format: '24h', locale: 'en' }
		});
		check('settings: created with notify_new_events on', settings.status === 200);

		// ---- THE regression: creating an event must fire EVERY hook ---------
		// A recurring event with a reminder, seeded a week ago. The reminder
		// scheduler (010) must produce a scheduled_reminders row for the NEXT
		// occurrence even though other handlers (025) share the same hook —
		// this is exactly what hook-chain suppression broke in production.
		const now = new Date();
		const occ = new Date(now.getTime() + 2 * 3600000); // next occurrence ~+2h
		const seed = new Date(occ.getTime() - 7 * 86400000);
		const created = await api('POST', '/api/collections/events/records', {
			token,
			body: {
				user: userId,
				title: 'IT recurring',
				start_time: pbDate(seed),
				is_all_day: false,
				recurrence_rule: { frequency: 'weekly' },
				reminders: [{ minutes_before: 30, type: 'notification' }]
			}
		});
		check('events: create succeeds', created.status === 200 && !!created.json?.id, JSON.stringify(created.json).slice(0, 200));
		const evId = created.json.id;

		await sleep(500); // hooks run synchronously, but give the log a beat

		// BOTH events-create handlers must observably run. Hook file load
		// order is filesystem-dependent (empirically NOT always alphabetical),
		// so when a handler skips e.next() the survivor is arbitrary —
		// asserting both side effects catches the suppression whichever way
		// it lands.
		const logAfterCreate = fs.readFileSync(logPath, 'utf8');
		check(
			"hook chain: new-event notification hook ran (e.next regression)",
			logAfterCreate.includes("[new-event-notify] 'IT recurring'"),
			'no [new-event-notify] line in pb.log'
		);
		const rem = await api(
			'GET',
			`/api/collections/scheduled_reminders/records?filter=${encodeURIComponent(`event = "${evId}"`)}`,
			{ token }
		);
		check('hook chain: reminder scheduled on CREATE (e.next regression)', rem.json?.totalItems === 1, `totalItems=${rem.json?.totalItems}`);
		const expected = new Date(occ.getTime() - 30 * 60000);
		check(
			'reminder targets the next occurrence, not the past seed',
			rem.json?.items?.[0]?.scheduled_for === pbDate(expected),
			`${rem.json?.items?.[0]?.scheduled_for} != ${pbDate(expected)}`
		);

		// ---- recurring seeds outside the range are still fetched ------------
		const rangeStart = new Date(now.getTime() + 86400000); // tomorrow
		const rangeEnd = new Date(now.getTime() + 8 * 86400000);
		const filter = `(start_time >= "${rangeStart.toISOString()}" || recurrence_rule != null) && start_time <= "${rangeEnd.toISOString()}"`;
		const list = await api('GET', `/api/collections/events/records?filter=${encodeURIComponent(filter)}`, { token });
		check('filter: recurring seed outside range is returned', list.json?.items?.some((i) => i.id === evId), `totalItems=${list.json?.totalItems}`);

		// ---- TRMNL feed expands the recurrence into future days -------------
		const feed = await api('GET', '/api/calendhd/trmnl?days=8');
		const feedDays = feed.json?.days || [];
		const hits = feedDays.filter((d) => (d.events || []).some((ev) => ev.title === 'IT recurring'));
		check('trmnl: recurring event expanded into a future day', feed.status === 200 && hits.length >= 1, `days with hit=${hits.length}`);

		// ---- update reschedules; pause cancels ------------------------------
		const occ2 = new Date(now.getTime() + 3 * 3600000);
		const upd = await api('PATCH', `/api/collections/events/records/${evId}`, {
			token,
			body: { start_time: pbDate(new Date(occ2.getTime() - 7 * 86400000)) }
		});
		check('events: update succeeds', upd.status === 200);
		const rem2 = await api(
			'GET',
			`/api/collections/scheduled_reminders/records?filter=${encodeURIComponent(`event = "${evId}"`)}`,
			{ token }
		);
		check(
			'hook chain: update reschedules to the new occurrence',
			rem2.json?.totalItems === 1 && rem2.json?.items?.[0]?.scheduled_for === pbDate(new Date(occ2.getTime() - 30 * 60000)),
			JSON.stringify(rem2.json?.items?.map((i) => i.scheduled_for))
		);

		await api('PATCH', `/api/collections/events/records/${evId}`, { token, body: { is_paused: true } });
		const rem3 = await api(
			'GET',
			`/api/collections/scheduled_reminders/records?filter=${encodeURIComponent(`event = "${evId}"`)}`,
			{ token }
		);
		check('pause: pending reminders cancelled', rem3.json?.totalItems === 0, `totalItems=${rem3.json?.totalItems}`);

		// Resume it so the backup below holds an active event: restore must
		// prove 010 reschedules its reminder and 025 stays quiet for it (both
		// hooks skip paused events, which would make those checks vacuous).
		await api('PATCH', `/api/collections/events/records/${evId}`, { token, body: { is_paused: false } });
		const rem4 = await api(
			'GET',
			`/api/collections/scheduled_reminders/records?filter=${encodeURIComponent(`event = "${evId}"`)}`,
			{ token }
		);
		check('resume: reminder rescheduled', rem4.json?.totalItems === 1, `totalItems=${rem4.json?.totalItems}`);

		// ---- backup export ---------------------------------------------------
		// Seed one record per relation shape: a category, a template pointing
		// at it, and an active daily routine (its create hook generates today's
		// routine events, which point back at the routine).
		const cat = await api('POST', '/api/collections/categories/records', {
			token,
			body: { user: userId, name: 'IT category', color: '#7C9885' }
		});
		check('backup seed: category created', cat.status === 200, JSON.stringify(cat.json).slice(0, 200));
		const tpl = await api('POST', '/api/collections/templates/records', {
			token,
			body: { user: userId, name: 'IT template', category: cat.json?.id }
		});
		check('backup seed: template created', tpl.status === 200, JSON.stringify(tpl.json).slice(0, 200));
		const routine = await api('POST', '/api/collections/routine_templates/records', {
			token,
			body: {
				user: userId,
				name: 'IT routine',
				is_active: true,
				schedule: { days: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'], time: '06:00' },
				steps: [
					{ title: 'IT step one', duration_minutes: 10 },
					{ title: 'IT step two', duration_minutes: 15 }
				]
			}
		});
		check('backup seed: routine created', routine.status === 200, JSON.stringify(routine.json).slice(0, 200));

		const exp = await api('GET', '/api/calendhd/backup', { token });
		// Task 3 (restore) reuses this exported envelope.
		const backup = exp.json || {};
		check('backup: export returns 200', exp.status === 200, `status=${exp.status}`);
		check('backup: format + version', backup.format === 'calendhd-backup' && backup.version === 1, `${backup.format} v${backup.version}`);
		check('backup: schema is the newest repo migration', /^\d{4}_.+\.js$/.test(backup.schema || ''), `schema=${backup.schema}`);
		const exportedKeys = [
			'categories',
			'templates',
			'routine_templates',
			'events',
			'calendar_subscriptions',
			'external_event_reminders',
			'external_event_pauses',
			'user_settings'
		];
		check(
			'backup: every included collection is an array',
			exportedKeys.every((k) => Array.isArray(backup.collections?.[k])),
			JSON.stringify(Object.keys(backup.collections || {}))
		);
		const exportedEv = (backup.collections?.events || []).find((ev) => ev.title === 'IT recurring');
		check('backup: recurring event exported', !!exportedEv);
		check(
			'backup: json fields are parsed objects, not bytes',
			exportedEv?.recurrence_rule?.frequency === 'weekly',
			JSON.stringify(exportedEv?.recurrence_rule)
		);
		check('backup: user field stripped', !!exportedEv && !('user' in exportedEv));
		check(
			'backup: routine steps exported as an array',
			Array.isArray(backup.collections?.routine_templates?.[0]?.steps) && backup.collections.routine_templates[0].steps.length === 2,
			JSON.stringify(backup.collections?.routine_templates?.[0]?.steps)
		);
		const disposition = exp.headers?.get('content-disposition') || '';
		check(
			'backup: served as a dated attachment',
			/^attachment; filename="calendhd-backup-\d{4}-\d{2}-\d{2}\.json"$/.test(disposition),
			disposition
		);
		const anon = await api('GET', '/api/calendhd/backup');
		check('backup: requires auth', anon.status === 401, `status=${anon.status}`);

		// ---- restore ---------------------------------------------------------
		const clone = () => JSON.parse(JSON.stringify(backup));
		const restore = (body, tok = token) => api('POST', '/api/calendhd/restore', { token: tok, body });
		const routineId = routine.json?.id;
		// Routine events for the local "today" (PB runs on this machine, so the
		// generator's local day matches ours), grouped by (routine, step).
		const todayRoutineCounts = async () => {
			const d = new Date();
			const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0);
			const end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);
			const f = `routine_template != "" && start_time >= "${pbDate(start)}" && start_time <= "${pbDate(end)}"`;
			const r = await api('GET', `/api/collections/events/records?perPage=200&filter=${encodeURIComponent(f)}`, { token });
			const counts = {};
			for (const it of r.json?.items || []) {
				const k = `${it.routine_template}:${it.routine_step_index}`;
				counts[k] = (counts[k] || 0) + 1;
			}
			return counts;
		};
		const exactlyOncePerStep = (counts) =>
			Object.keys(counts).length === 2 &&
			counts[`${routineId}:0`] === 1 &&
			counts[`${routineId}:1`] === 1;
		const countEvents = async () => (await api('GET', '/api/collections/events/records?perPage=1', { token })).json?.totalItems;

		const beforeRoutine = await todayRoutineCounts();
		check('restore setup: today has one event per routine step', exactlyOncePerStep(beforeRoutine), JSON.stringify(beforeRoutine));

		// 1. Quiet + exact round trip
		await api('PATCH', `/api/collections/categories/records/${cat.json?.id}`, { token, body: { name: 'IT renamed' } });
		await api('DELETE', `/api/collections/templates/records/${tpl.json?.id}`, { token });
		const extra = await api('POST', '/api/collections/events/records', {
			token,
			body: { user: userId, title: 'IT extra', start_time: pbDate(new Date(now.getTime() + 5 * 3600000)) }
		});
		check('restore setup: extra event created', extra.status === 200);
		await sleep(300);
		const logLenBefore = fs.readFileSync(logPath, 'utf8').length;
		const r1 = await restore(backup);
		check('restore: returns 200 ok', r1.status === 200 && r1.json?.ok === true, `${r1.status} ${JSON.stringify(r1.json).slice(0, 300)}`);
		check('restore: nothing skipped', r1.json?.skipped?.length === 0, JSON.stringify(r1.json?.skipped));
		check('restore: counts events', r1.json?.counts?.events === backup.collections.events.length, JSON.stringify(r1.json?.counts));
		const cat1 = await api('GET', `/api/collections/categories/records/${cat.json?.id}`, { token });
		check('restore: category name is back', cat1.json?.name === 'IT category', JSON.stringify(cat1.json?.name));
		const tpl1 = await api('GET', `/api/collections/templates/records/${tpl.json?.id}`, { token });
		check('restore: template exists again with the same id', tpl1.status === 200 && tpl1.json?.category === cat.json?.id, `status=${tpl1.status}`);
		const extraGone = await api('GET', `/api/collections/events/records/${extra.json?.id}`, { token });
		check("restore: 'IT extra' is gone", extraGone.status === 404, `status=${extraGone.status}`);
		// Same ids, not look-alikes: a routine delete cascade or regeneration
		// running during the restore would swap routine events for new rows.
		const allEv = await api('GET', '/api/collections/events/records?perPage=200', { token });
		const gotIds = (allEv.json?.items || []).map((ev) => ev.id).sort();
		const wantIds = backup.collections.events.map((ev) => ev.id).sort();
		check('restore: event ids match the backup exactly', JSON.stringify(gotIds) === JSON.stringify(wantIds), `got ${gotIds.length}, want ${wantIds.length}`);
		const afterRoutine = await todayRoutineCounts();
		check('restore: routine steps today exactly once each', exactlyOncePerStep(afterRoutine), JSON.stringify(afterRoutine));
		const rem5 = await api(
			'GET',
			`/api/collections/scheduled_reminders/records?filter=${encodeURIComponent(`event = "${evId}"`)}`,
			{ token }
		);
		check('restore: reminder rescheduled for the restored event', rem5.json?.totalItems === 1, `totalItems=${rem5.json?.totalItems}`);
		await sleep(300);
		const tail1 = fs.readFileSync(logPath, 'utf8').slice(logLenBefore);
		check(
			'restore: no new-event push during restore (quiet 025)',
			!tail1.includes('[new-event-notify]'),
			tail1.split('\n').filter((l) => l.includes('[new-event-notify]')).join(' | ')
		);

		// 2. Earlier-day backup: no routine events in the file
		const early = clone();
		early.collections.events = early.collections.events.filter((ev) => !ev.routine_template);
		const r2 = await restore(early);
		check('restore (earlier day): 200', r2.status === 200, `${r2.status} ${JSON.stringify(r2.json).slice(0, 300)}`);
		const earlyRoutine = await todayRoutineCounts();
		check('restore (earlier day): routine steps regenerated exactly once', exactlyOncePerStep(earlyRoutine), JSON.stringify(earlyRoutine));

		// 3. Skip + clear: an invalid category is skipped, the template keeps
		// living without its category
		const bad = clone();
		bad.collections.categories.find((c) => c.id === cat.json?.id).name = 'x'.repeat(101);
		const catEventId = 'itcateventxxxx1';
		bad.collections.events.push({
			id: catEventId,
			title: 'IT event in skipped category',
			start_time: pbDate(new Date(now.getTime() + 4 * 3600000)),
			is_all_day: false,
			category: cat.json?.id
		});
		const r3 = await restore(bad);
		check('restore (skip): 200', r3.status === 200, `${r3.status} ${JSON.stringify(r3.json).slice(0, 300)}`);
		const sk = r3.json?.skipped || [];
		check(
			'restore (skip): one categories entry skipped',
			sk.length === 1 && sk[0].collection === 'categories' && sk[0].id === cat.json?.id && !!sk[0].reason,
			JSON.stringify(sk)
		);
		const tpl3 = await api('GET', `/api/collections/templates/records/${tpl.json?.id}`, { token });
		check('restore (skip): template kept with category cleared', tpl3.status === 200 && tpl3.json?.category === '', JSON.stringify(tpl3.json?.category));
		const ev3 = await api('GET', `/api/collections/events/records/${catEventId}`, { token });
		check('restore (skip): event kept with category cleared', ev3.status === 200 && ev3.json?.category === '', `${ev3.status} ${JSON.stringify(ev3.json?.category)}`);
		check('restore (skip): cleared counts template + event', r3.json?.cleared >= 2, `cleared=${r3.json?.cleared}`);
		check(
			'restore (skip): reason is cleaned (no GoError prefix, no trailing ..)',
			!!sk[0]?.reason && !/^GoError/.test(sk[0].reason) && !/\.\.$/.test(sk[0].reason),
			JSON.stringify(sk[0]?.reason)
		);

		// 4. Rejections change nothing
		const evCount = await countEvents();
		const r4a = await restore({ format: 'nope' });
		check('restore: rejects a non-backup with 400 not_backup', r4a.status === 400 && r4a.json?.code === 'not_backup', `${r4a.status} ${JSON.stringify(r4a.json)}`);
		const future = clone();
		future.schema = '9999_future.js';
		const r4b = await restore(future);
		check('restore: rejects a newer schema with 400 schema_too_new', r4b.status === 400 && r4b.json?.code === 'schema_too_new', `${r4b.status} ${JSON.stringify(r4b.json)}`);
		check('restore: rejections leave data unchanged', (await countEvents()) === evCount, `before=${evCount}`);
		const r4c = await restore(backup, '');
		check('restore: requires auth', r4c.status === 401, `status=${r4c.status}`);

		// Ruling: a superuser token must not restore (user = auth id would
		// orphan every record).
		const su = spawnSync(PB_BIN, ['superuser', 'upsert', 'it-su@example.com', 'it-superuser-pass', `--dir=${dataDir}`], { encoding: 'utf8' });
		check('restore setup: superuser created', su.status === 0, (su.stderr || su.stdout || '').slice(0, 200));
		const suAuth = await api('POST', '/api/collections/_superusers/auth-with-password', {
			body: { identity: 'it-su@example.com', password: 'it-superuser-pass' }
		});
		const evBeforeSu = await countEvents();
		const r4d = await restore(backup, suAuth.json?.token || 'none');
		check('restore: superuser auth rejected with 403 forbidden', r4d.status === 403 && r4d.json?.code === 'forbidden', `${r4d.status} ${JSON.stringify(r4d.json)}`);
		check('restore: superuser rejection leaves data unchanged', (await countEvents()) === evBeforeSu, `before=${evBeforeSu}`);
		console.log('info: skip reason = ' + JSON.stringify(sk[0]?.reason));

		// 5. A file from another install: its user ids are overwritten
		const foreign = clone();
		for (const k of Object.keys(foreign.collections)) {
			for (const rec of foreign.collections[k]) rec.user = 'aaaaaaaaaaaaaaa';
		}
		const r5 = await restore(foreign);
		check('restore (foreign user): 200', r5.status === 200, `${r5.status} ${JSON.stringify(r5.json).slice(0, 300)}`);
		const allEv5 = await api('GET', '/api/collections/events/records?perPage=200', { token });
		const gotIds5 = (allEv5.json?.items || []).map((ev) => ev.id).sort();
		const wantIds5 = foreign.collections.events.map((ev) => ev.id).sort();
		check('restore (foreign user): event ids match the backup', JSON.stringify(gotIds5) === JSON.stringify(wantIds5), `got ${gotIds5.length}, want ${wantIds5.length}`);
		const one5 = await api('GET', `/api/collections/events/records/${wantIds5[0]}`, { token });
		check('restore (foreign user): records owned by the current user', one5.status === 200 && one5.json?.user === userId, `${one5.status} user=${one5.json?.user}`);

		// 6. A post-commit hook throws (test-only hook above): the data was
		// replaced, so the route must say so (200 + warning) and still run the
		// routine generator — not report restore_failed.
		const late = clone();
		late.collections.events = late.collections.events.filter((ev) => !ev.routine_template);
		const throwId = 'itthrowaftercm1';
		late.collections.events.push({
			id: throwId,
			title: THROW_TITLE,
			start_time: pbDate(new Date(now.getTime() + 6 * 3600000)),
			is_all_day: false
		});
		const r6 = await restore(late);
		check(
			'restore (post-commit hook throws): 200 ok with a warning',
			r6.status === 200 && r6.json?.ok === true && typeof r6.json?.warning === 'string' && r6.json.warning.length > 0,
			`${r6.status} ${JSON.stringify(r6.json).slice(0, 300)}`
		);
		const ev6 = await api('GET', `/api/collections/events/records/${throwId}`, { token });
		check('restore (post-commit hook throws): data was committed', ev6.status === 200, `status=${ev6.status}`);
		const lateRoutine = await todayRoutineCounts();
		check('restore (post-commit hook throws): routine steps still regenerated', exactlyOncePerStep(lateRoutine), JSON.stringify(lateRoutine));
		const r6b = await restore(backup);
		check('restore: clean restore after the warning case has no warning', r6b.status === 200 && !('warning' in (r6b.json || {})), `${r6b.status} ${JSON.stringify(r6b.json).slice(0, 200)}`);

		// ---- hooks loaded without errors ------------------------------------
		const log = fs.readFileSync(logPath, 'utf8');
		const loadErrors = log.split('\n').filter((l) => /failed to (load|run) hook|SyntaxError|ReferenceError/i.test(l));
		check('hooks: no load errors in server log', loadErrors.length === 0, loadErrors.slice(0, 3).join(' | '));
	} finally {
		cleanup();
		await sleep(300);
		try {
			fs.rmSync(dataDir, { recursive: true, force: true });
		} catch {
			/* leave temp dir for inspection */
		}
	}

	console.log(`\n${passed} passed, ${failures} failed`);
	process.exit(failures ? 1 : 0);
}

main().catch((err) => {
	console.error('FAIL: integration crashed: ' + (err && err.stack ? err.stack : err));
	process.exit(1);
});
