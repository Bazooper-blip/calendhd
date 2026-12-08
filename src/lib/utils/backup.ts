import { format } from 'date-fns';
import type { BackupSummary } from '#types';

const LAST_BACKUP_KEY = 'calendhd_last_backup_at';

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function countRows(collections: Record<string, unknown>, name: string): number {
	const rows = collections[name];
	return Array.isArray(rows) ? rows.length : 0;
}

// Shallow sanity check + counts for the restore confirmation dialog. Full
// validation happens server-side on POST /api/calendhd/restore.
export function summarizeBackup(raw: unknown): BackupSummary | null {
	if (!isRecord(raw)) return null;
	if (raw.format !== 'calendhd-backup') return null;
	if (typeof raw.version !== 'number') return null;
	if (!isRecord(raw.collections)) return null;
	if (typeof raw.exported_at !== 'string') return null;
	const exportedAt = new Date(raw.exported_at);
	if (Number.isNaN(exportedAt.getTime())) return null;

	const collections = raw.collections;
	return {
		exportedAt,
		events: countRows(collections, 'events'),
		routines: countRows(collections, 'routine_templates'),
		categories: countRows(collections, 'categories'),
		templates: countRows(collections, 'templates')
	};
}

// Local calendar date, so a late-evening export is named for "today".
export function backupFilename(d: Date): string {
	return `calendhd-backup-${format(d, 'yyyy-MM-dd')}.json`;
}

// Last successful export, per device. Storage can be missing (node, SSR-less
// tests) or blocked (private mode) — treat as "never" and ignore writes.
export function getLastBackupAt(): Date | null {
	try {
		const stored = localStorage.getItem(LAST_BACKUP_KEY);
		if (!stored) return null;
		const d = new Date(stored);
		return Number.isNaN(d.getTime()) ? null : d;
	} catch {
		return null;
	}
}

export function setLastBackupAt(d: Date): void {
	try {
		localStorage.setItem(LAST_BACKUP_KEY, d.toISOString());
	} catch {
		// Storage unavailable — nothing to remember
	}
}
