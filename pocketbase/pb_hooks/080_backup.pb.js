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
