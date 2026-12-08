// Standalone Node test for the pure backup helpers (pb_hooks/backup_helpers.js).
// The module runs in PocketBase's goja runtime, so it's loaded with the same
// CJS-wrapper loader as the other hook tests (the repo is "type": "module").
//
//   Run:  node pocketbase/tests/backup.test.cjs

const fs = require('fs');
const path = require('path');

// --- tiny assert harness ---
let failures = 0;
let passed = 0;
function check(name, cond, detail) {
	if (cond) {
		passed++;
	} else {
		failures++;
		console.error('FAIL: ' + name + (detail ? '  -> ' + detail : ''));
	}
}

function pbRequire(p) {
	const src = fs.readFileSync(p, 'utf8');
	const mod = { exports: {} };
	new Function('module', 'exports', 'require', src)(mod, mod.exports, require);
	return mod.exports;
}

const b = pbRequire(path.join(__dirname, '..', 'pb_hooks', 'backup_helpers.js'));

function same(a, c) {
	return JSON.stringify(a) === JSON.stringify(c);
}

// --- constants ---
check('FORMAT', b.FORMAT === 'calendhd-backup');
check('VERSION', b.VERSION === 1);
check(
	'COLLECTIONS insert order',
	same(b.COLLECTIONS, [
		'categories',
		'templates',
		'routine_templates',
		'events',
		'calendar_subscriptions',
		'external_event_reminders',
		'external_event_pauses',
		'user_settings'
	])
);
check(
	'DERIVED_COLLECTIONS',
	same(b.DERIVED_COLLECTIONS, ['external_scheduled_reminders', 'external_events', 'scheduled_reminders'])
);
check(
	'DELETE_ORDER',
	same(b.DELETE_ORDER, [
		'external_event_reminders',
		'external_event_pauses',
		'external_scheduled_reminders',
		'external_events',
		'scheduled_reminders',
		'events',
		'routine_templates',
		'templates',
		'categories',
		'calendar_subscriptions',
		'user_settings'
	])
);
check(
	'RELATIONS',
	same(b.RELATIONS, {
		templates: { category: { to: 'categories', required: false } },
		events: {
			category: { to: 'categories', required: false },
			routine_template: { to: 'routine_templates', required: false }
		},
		external_event_reminders: { subscription: { to: 'calendar_subscriptions', required: true } },
		external_event_pauses: { subscription: { to: 'calendar_subscriptions', required: true } }
	}),
	JSON.stringify(b.RELATIONS)
);

// --- shapeForExport ---
const shaped = b.shapeForExport('events', {
	id: 'e1',
	user: 'u',
	created: 'x',
	updated: 'y',
	collectionId: 'c',
	collectionName: 'events',
	expand: {},
	title: 'T',
	recurrence_rule: { frequency: 'weekly' }
});
check(
	'shape: events stripped',
	same(shaped, { id: 'e1', title: 'T', recurrence_rule: { frequency: 'weekly' } }),
	JSON.stringify(shaped)
);
const subIn = { id: 's1', url: 'https://a', last_refreshed: 'z', error_message: 'boom' };
const sub = b.shapeForExport('calendar_subscriptions', subIn);
check('shape: subscription drops last_refreshed', !('last_refreshed' in sub));
check('shape: subscription drops error_message', !('error_message' in sub));
check('shape: subscription keeps url', sub.url === 'https://a');
check('shape: input not mutated', subIn.last_refreshed === 'z' && subIn.error_message === 'boom');
const evKeep = b.shapeForExport('events', { id: 'e2', error_message: 'kept' });
check('shape: sync fields only stripped on subscriptions', evKeep.error_message === 'kept');

// --- isNewerSchema ---
check('schema: newer', b.isNewerSchema('0016_future.js', '0015_template_recurrence.js') === true);
check('schema: older', b.isNewerSchema('0014_x.js', '0015_template_recurrence.js') === false);
check('schema: equal', b.isNewerSchema('0015_x.js', '0015_x.js') === false);
check('schema: empty a', b.isNewerSchema('', '0015_x.js') === false);
check('schema: missing a', b.isNewerSchema(undefined, '0015_x.js') === false);

// --- validateBackup ---
const SERVER = '0015_template_recurrence.js';
function file(overrides, collections) {
	const base = { format: 'calendhd-backup', version: 1, schema: SERVER, collections: collections || {} };
	for (const k in overrides) base[k] = overrides[k];
	return base;
}
function code(obj) {
	const r = b.validateBackup(obj, SERVER);
	return r.ok ? 'ok' : r.code;
}

check('validate: wrong format', b.validateBackup({ format: 'nope' }, '0015_x.js').code === 'not_backup');
check('validate: null', code(null) === 'not_backup');
check('validate: string', code('calendhd-backup') === 'not_backup');
check('validate: array', code([]) === 'not_backup');
const nb = b.validateBackup(null, SERVER);
check('validate: failure has message', nb.ok === false && typeof nb.message === 'string' && nb.message.length > 0);
check('validate: version 2', code(file({ version: 2 })) === 'version_too_new');
check('validate: version not a number', code(file({ version: '1' })) === 'version_too_new');
check('validate: version missing', code(file({ version: undefined })) === 'version_too_new');
check('validate: schema newer', code(file({ schema: '0016_future.js' })) === 'schema_too_new');
check('validate: schema same', code(file({ schema: SERVER })) === 'ok');
check('validate: schema missing', code(file({ schema: undefined })) === 'ok');
check('validate: collections missing', code(file({ collections: undefined })) === 'bad_collection');
check('validate: collections not object', code(file({ collections: 'x' })) === 'bad_collection');
check('validate: collections array', code(file({ collections: [] })) === 'bad_collection');
check('validate: events not array', code(file({}, { events: {} })) === 'bad_collection');
check('validate: missing keys ok', code(file({}, {})) === 'ok');
check('validate: event without id', code(file({}, { events: [{ title: 'x' }] })) === 'missing_id');
check('validate: event empty id', code(file({}, { events: [{ id: '' }] })) === 'missing_id');
check('validate: event numeric id', code(file({}, { events: [{ id: 5 }] })) === 'missing_id');
check('validate: null record', code(file({}, { events: [null] })) === 'missing_id');
check(
	'validate: dangling category',
	code(file({}, { events: [{ id: 'e1', category: 'nope' }] })) === 'dangling_relation'
);
check('validate: empty category ok', code(file({}, { events: [{ id: 'e1', category: '' }] })) === 'ok');
check(
	'validate: dangling required subscription',
	code(file({}, { external_event_pauses: [{ id: 'p1', subscription: 's9' }] })) === 'dangling_relation'
);
check(
	'validate: relation target in wrong collection is dangling',
	code(file({}, { routine_templates: [{ id: 'c1' }], events: [{ id: 'e1', category: 'c1' }] })) ===
		'dangling_relation'
);
const valid = b.validateBackup(
	file(
		{},
		{
			categories: [{ id: 'c1', name: 'Work' }],
			templates: [],
			routine_templates: [],
			events: [{ id: 'e1', title: 'T', category: 'c1' }],
			calendar_subscriptions: [],
			external_event_reminders: [],
			external_event_pauses: [],
			user_settings: []
		}
	),
	SERVER
);
check('validate: minimal valid file', same(valid, { ok: true }), JSON.stringify(valid));

// --- resolveRelations ---
const evIn = { id: 'e1', category: 'c1' };
const rr = b.resolveRelations('events', evIn, { 'categories:c1': true });
check('resolve: optional cleared', same(rr, { rec: { id: 'e1', category: '' }, cleared: 1 }), JSON.stringify(rr));
check('resolve: input not mutated', evIn.category === 'c1');
check('resolve: returns copy', rr.rec !== evIn);
const rp = b.resolveRelations('external_event_pauses', { id: 'p1', subscription: 's1' }, {
	'calendar_subscriptions:s1': true
});
check('resolve: required skipped -> null', rp.rec === null);
const rk = b.resolveRelations('events', { id: 'e1', category: 'c2', routine_template: 'r1' }, {
	'categories:c1': true
});
check(
	'resolve: unskipped kept',
	same(rk, { rec: { id: 'e1', category: 'c2', routine_template: 'r1' }, cleared: 0 }),
	JSON.stringify(rk)
);
const rn = b.resolveRelations('user_settings', { id: 'u1' }, {});
check('resolve: no relations', same(rn, { rec: { id: 'u1' }, cleared: 0 }));

// --- recordLabel ---
check('label: title', b.recordLabel({ id: 'x', title: 'Dentist' }) === 'Dentist');
check('label: name', b.recordLabel({ id: 'x', name: 'Work' }) === 'Work');
check('label: ical_uid', b.recordLabel({ id: 'x', ical_uid: 'uid@a' }) === 'uid@a');
check('label: id', b.recordLabel({ id: 'x' }) === 'x');

// --- cleanError ---
check(
	'cleanError: strips GoError prefix and doubled full stop',
	b.cleanError('GoError: name: Must be no more than 100 character(s)..') === 'name: Must be no more than 100 character(s).'
);
check('cleanError: plain text unchanged', b.cleanError(new Error('boom')) === 'Error: boom');

console.log(passed + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
