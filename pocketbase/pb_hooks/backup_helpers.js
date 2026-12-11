// Pure helpers for backup export/restore (loaded via require() inside
// 080_backup.pb.js route callbacks). No PB globals, no Node APIs: this file
// runs in PocketBase's goja runtime and under Node in pocketbase/tests/.
// Not named *.pb.js so PocketBase doesn't load it as a hook.

var FORMAT = 'calendhd-backup';
var VERSION = 1;

// Insert order: relation targets before the records that point at them.
var COLLECTIONS = [
	'categories',
	'templates',
	'routine_templates',
	'events',
	'calendar_subscriptions',
	'external_event_reminders',
	'external_event_pauses',
	'user_settings'
];

// Rebuilt by hooks/sync after restore; wiped but never exported.
var DERIVED_COLLECTIONS = ['external_scheduled_reminders', 'external_events', 'scheduled_reminders'];

var DELETE_ORDER = ['external_event_reminders', 'external_event_pauses']
	.concat(DERIVED_COLLECTIONS)
	.concat(['events', 'routine_templates', 'templates', 'categories', 'calendar_subscriptions', 'user_settings']);

var RELATIONS = {
	templates: { category: { to: 'categories', required: false } },
	events: {
		category: { to: 'categories', required: false },
		routine_template: { to: 'routine_templates', required: false }
	},
	external_event_reminders: { subscription: { to: 'calendar_subscriptions', required: true } },
	external_event_pauses: { subscription: { to: 'calendar_subscriptions', required: true } }
};

var STRIPPED_FIELDS = ['user', 'created', 'updated', 'collectionId', 'collectionName', 'expand'];
var STRIPPED_BY_COLLECTION = {
	calendar_subscriptions: ['last_refreshed', 'error_message']
};

function shapeForExport(collection, apiRecord) {
	var drop = STRIPPED_FIELDS.concat(STRIPPED_BY_COLLECTION[collection] || []);
	var out = {};
	for (var k in apiRecord) {
		if (Object.prototype.hasOwnProperty.call(apiRecord, k) && drop.indexOf(k) === -1) {
			out[k] = apiRecord[k];
		}
	}
	return out;
}

// Migration filenames are zero-padded (0001_..., 0015_...), so plain string
// comparison orders them.
function isNewerSchema(a, b) {
	if (!a) return false;
	return String(a) > String(b || '');
}

function fail(code, message) {
	return { ok: false, code: code, message: message };
}

function isPlainObject(v) {
	return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function validateBackup(obj, serverSchema) {
	if (!isPlainObject(obj) || obj.format !== FORMAT) {
		return fail('not_backup', 'Not a calenDHD backup file');
	}
	if (typeof obj.version !== 'number' || obj.version > VERSION) {
		return fail('version_too_new', 'Backup version ' + obj.version + ' is not supported (max ' + VERSION + ')');
	}
	if (isNewerSchema(obj.schema, serverSchema)) {
		return fail('schema_too_new', 'Backup schema ' + obj.schema + ' is newer than this server (' + serverSchema + ')');
	}
	var cols = obj.collections;
	if (!isPlainObject(cols)) {
		return fail('bad_collection', 'Backup has no collections object');
	}

	var ids = {};
	var i, j, name, list, rec;
	for (i = 0; i < COLLECTIONS.length; i++) {
		name = COLLECTIONS[i];
		ids[name] = {};
		if (cols[name] === undefined) continue;
		list = cols[name];
		if (!Array.isArray(list)) {
			return fail('bad_collection', 'Collection ' + name + ' is not a list');
		}
		for (j = 0; j < list.length; j++) {
			rec = list[j];
			if (!isPlainObject(rec) || typeof rec.id !== 'string' || rec.id === '') {
				return fail('missing_id', 'A record in ' + name + ' has no id');
			}
			ids[name][rec.id] = true;
		}
	}

	for (i = 0; i < COLLECTIONS.length; i++) {
		name = COLLECTIONS[i];
		var rels = RELATIONS[name];
		if (!rels || !cols[name]) continue;
		list = cols[name];
		for (j = 0; j < list.length; j++) {
			rec = list[j];
			for (var field in rels) {
				var v = rec[field];
				if (v && !Object.prototype.hasOwnProperty.call(ids[rels[field].to], v)) {
					return fail(
						'dangling_relation',
						name + ' ' + rec.id + ' points at missing ' + rels[field].to + ' ' + v
					);
				}
			}
		}
	}
	return { ok: true };
}

function resolveRelations(collection, rec, skipped) {
	var copy = {};
	for (var k in rec) {
		if (Object.prototype.hasOwnProperty.call(rec, k)) copy[k] = rec[k];
	}
	var cleared = 0;
	var rels = RELATIONS[collection] || {};
	for (var field in rels) {
		var v = copy[field];
		if (!v || !skipped[rels[field].to + ':' + v]) continue;
		if (rels[field].required) return { rec: null, cleared: cleared };
		copy[field] = '';
		cleared++;
	}
	return { rec: copy, cleared: cleared };
}

function recordLabel(rec) {
	return rec.title || rec.name || rec.ical_uid || rec.id;
}

// Newest applied repo migration (e.g. "0015_template_recurrence.js"). The GLOB
// skips PocketBase's own timestamp-named system migrations, which would
// otherwise sort first. The one function here that touches PB APIs (`app`,
// DynamicModel): only callable inside the goja runtime, so it's covered by
// the live integration test rather than the Node unit tests.
function currentSchema(app) {
	var row = new DynamicModel({ file: '' });
	try {
		app
			.db()
			.newQuery("SELECT file FROM _migrations WHERE file GLOB '[0-9][0-9][0-9][0-9]_*.js' ORDER BY file DESC LIMIT 1")
			.one(row);
	} catch (_) {
		return '';
	}
	return row.file;
}

// Readable error text for the skipped list: PB JSVM's String(err) gives
// "GoError: name: Must be no more than 100 character(s).." — drop the
// prefix and the doubled full stop.
function cleanError(err) {
	return String(err)
		.replace(/^GoError:\s*/, '')
		.replace(/\.\.$/, '.');
}

module.exports = {
	FORMAT: FORMAT,
	VERSION: VERSION,
	COLLECTIONS: COLLECTIONS,
	DERIVED_COLLECTIONS: DERIVED_COLLECTIONS,
	DELETE_ORDER: DELETE_ORDER,
	RELATIONS: RELATIONS,
	shapeForExport: shapeForExport,
	isNewerSchema: isNewerSchema,
	validateBackup: validateBackup,
	resolveRelations: resolveRelations,
	recordLabel: recordLabel,
	currentSchema: currentSchema,
	cleanError: cleanError
};
