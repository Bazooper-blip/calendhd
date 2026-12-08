/// <reference path="../pb_data/types.d.ts" />

// GET /api/calendhd/backup - Export every user-owned record as one JSON file.
// Derived collections (external_events, scheduled reminders) are left out:
// hooks and subscription sync rebuild them after a restore.
routerAdd("GET", "/api/calendhd/backup", function(e) {
    var authRecord = e.auth;
    if (!authRecord) {
        return e.json(401, { error: "Authentication required" });
    }

    // PB JSVM runs callbacks in an isolated goja runtime — require inside.
    var backup = require(`${__hooks}/backup_helpers.js`);
    var uid = authRecord.id;

    var collections = {};
    for (var i = 0; i < backup.COLLECTIONS.length; i++) {
        var name = backup.COLLECTIONS[i];
        var records = $app.findAllRecords(name, $dbx.hashExp({ user: uid }));
        var out = [];
        for (var j = 0; j < records.length; j++) {
            // Round-trip through JSON: gives the API shape with json fields
            // parsed (record.get() would return byte arrays).
            out.push(backup.shapeForExport(name, JSON.parse(JSON.stringify(records[j]))));
        }
        collections[name] = out;
    }

    var now = new Date();
    var date = now.toISOString().slice(0, 10);
    e.response.header().set(
        "Content-Disposition",
        'attachment; filename="calendhd-backup-' + date + '.json"'
    );
    return e.json(200, {
        format: backup.FORMAT,
        version: backup.VERSION,
        schema: backup.currentSchema($app),
        exported_at: now.toISOString(),
        collections: collections
    });
});

// POST /api/calendhd/restore - Replace the user's data with a backup file.
// Validates the whole file first (400, nothing touched), then deletes and
// re-inserts everything in ONE transaction: a DB error aborts it (500) and
// leaves the calendar as it was. Records that fail field validation are
// skipped and reported instead. If a post-commit record hook throws, the
// data IS replaced: 200 with a `warning` string. PocketBase's default 32 MB body limit covers
// real backups (a few MB at most).
routerAdd("POST", "/api/calendhd/restore", function(e) {
    var authRecord = e.auth;
    if (!authRecord) {
        return e.json(401, { error: "Authentication required" });
    }
    // Restored records get user = the auth id, so it must be a real user
    // (a superuser id would orphan every record).
    if (authRecord.collection().name !== "users") {
        return e.json(403, { ok: false, code: "forbidden", message: "Restore requires the calendar user account" });
    }

    var backup = require(`${__hooks}/backup_helpers.js`);
    var uid = authRecord.id;
    // Round-trip to plain JS values: validateBackup/resolveRelations rely on
    // Array.isArray, for...in and hasOwnProperty.
    var body = JSON.parse(JSON.stringify(e.requestInfo().body));

    var serverSchema = backup.currentSchema($app);
    if (!serverSchema) {
        console.log("[backup] could not read the newest migration from _migrations; any backup with a schema will be rejected as too new");
    }
    var check = backup.validateBackup(body, serverSchema);
    if (!check.ok) {
        return e.json(400, check);
    }

    var counts = {};
    var skipped = [];
    var skippedMap = {};
    var cleared = 0;
    // Set as the LAST statement of the transaction body. PocketBase runs
    // after-success record hooks (010, 025, ...) after the commit, and an
    // exception from one surfaces from runInTransaction even though the data
    // is already replaced — bodyDone + probe tell that apart from an abort.
    var bodyDone = false;
    // One record whose presence (expectExists) or absence proves the commit
    // landed; null when the old and new id sets are identical (no proof).
    var probe = null;
    var warning = null;

    // Quiets 025 (new-event push) and 060 (routine regeneration) for the
    // records saved below. $app.store() is shared across goja runtimes.
    $app.store().set("calendhd.restoring", true);
    try {
        try {
            $app.runInTransaction(function(txApp) {
                var i, j, name;
                var deletedIds = {};
                var insertedIds = {};
                for (i = 0; i < backup.DELETE_ORDER.length; i++) {
                    var existing = txApp.findAllRecords(backup.DELETE_ORDER[i], $dbx.hashExp({ user: uid }));
                    for (j = 0; j < existing.length; j++) {
                        deletedIds[backup.DELETE_ORDER[i] + ":" + existing[j].id] = true;
                        txApp.delete(existing[j]);
                    }
                }

                for (i = 0; i < backup.COLLECTIONS.length; i++) {
                    name = backup.COLLECTIONS[i];
                    counts[name] = 0;
                    var list = body.collections[name] || [];
                    if (!list.length) continue;
                    var collection = txApp.findCollectionByNameOrId(name);
                    for (j = 0; j < list.length; j++) {
                        var resolved = backup.resolveRelations(name, list[j], skippedMap);
                        cleared += resolved.cleared;
                        var rec = resolved.rec;
                        if (rec === null) {
                            skipped.push({ collection: name, id: list[j].id, label: backup.recordLabel(list[j]), reason: "parent skipped" });
                            skippedMap[name + ":" + list[j].id] = true;
                            continue;
                        }

                        var record = new Record(collection);
                        record.set("id", rec.id);
                        for (var k in rec) {
                            if (k === "id" || k === "user") continue;
                            // Fields this server doesn't know are dropped.
                            if (!collection.fields.getByName(k)) continue;
                            record.set(k, rec[k]);
                        }
                        record.set("user", uid);

                        try {
                            txApp.validate(record);
                        } catch (err) {
                            skipped.push({ collection: name, id: rec.id, label: backup.recordLabel(rec), reason: backup.cleanError(err) });
                            skippedMap[name + ":" + rec.id] = true;
                            continue;
                        }
                        // Outside the try: any save failure aborts the transaction.
                        txApp.save(record);
                        counts[name]++;
                        insertedIds[name + ":" + rec.id] = true;
                    }
                }

                var key;
                for (key in insertedIds) {
                    if (!deletedIds[key]) { probe = { key: key, expectExists: true }; break; }
                }
                if (!probe) {
                    for (key in deletedIds) {
                        if (!insertedIds[key]) { probe = { key: key, expectExists: false }; break; }
                    }
                }
                bodyDone = true;
            });
        } catch (err) {
            if (!bodyDone) {
                console.log("[backup] restore failed: " + err);
                return e.json(500, { ok: false, code: "restore_failed", message: backup.cleanError(err) });
            }
            var committed = null;
            if (probe) {
                var sep = probe.key.indexOf(":");
                var exists = true;
                try {
                    $app.findRecordById(probe.key.slice(0, sep), probe.key.slice(sep + 1));
                } catch (_) {
                    exists = false;
                }
                committed = exists === probe.expectExists;
            }
            if (committed === false) {
                console.log("[backup] restore failed at commit: " + err);
                return e.json(500, { ok: false, code: "restore_failed", message: backup.cleanError(err) });
            }
            if (committed === null) {
                // Same ids before and after: can't tell commit from rollback.
                console.log("[backup] restore outcome unknown: " + err);
                return e.json(500, { ok: false, code: "restore_uncertain", message: backup.cleanError(err) });
            }
            console.log("[backup] restore committed, but a post-commit hook failed: " + err);
            warning = "A follow-up step failed after the data was restored: " + backup.cleanError(err);
        }

        // A backup from an earlier day lacks today's/tomorrow's routine
        // steps; the generator skips steps that already exist.
        // Best-effort: the restore has committed, so a failure here is
        // logged rather than reported as restore_failed.
        try {
            require(`${__hooks}/pb_helpers.js`).generateAllRoutineEvents();
        } catch (err) {
            console.log("[backup] routine generation after restore failed: " + err);
        }
    } finally {
        $app.store().remove("calendhd.restoring");
    }

    console.log("[backup] restored " + JSON.stringify(counts) + ", skipped " + skipped.length + ", cleared " + cleared);
    var result = { ok: true, counts: counts, skipped: skipped, cleared: cleared };
    if (warning) result.warning = warning;
    return e.json(200, result);
});
