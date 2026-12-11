import { afterEach, describe, expect, it, vi } from 'vitest';
import { backupFilename, getLastBackupAt, setLastBackupAt, summarizeBackup } from './backup';

describe('summarizeBackup', () => {
	it('counts collections and parses exported_at', () => {
		const s = summarizeBackup({
			format: 'calendhd-backup',
			version: 1,
			exported_at: '2026-11-12T10:00:00Z',
			collections: { events: [{}, {}], routine_templates: [{}], categories: [], templates: [{}] }
		});
		expect(s).not.toBeNull();
		expect(s?.exportedAt.toISOString()).toBe('2026-11-12T10:00:00.000Z');
		expect({
			events: s?.events,
			routines: s?.routines,
			categories: s?.categories,
			templates: s?.templates
		}).toEqual({ events: 2, routines: 1, categories: 0, templates: 1 });
	});

	it('returns null for non-backup input', () => {
		expect(summarizeBackup({ foo: 1 })).toBeNull();
		expect(summarizeBackup(null)).toBeNull();
		expect(summarizeBackup('x')).toBeNull();
	});

	it('counts missing collection keys as 0', () => {
		const s = summarizeBackup({
			format: 'calendhd-backup',
			version: 1,
			exported_at: '2026-11-12T10:00:00Z',
			collections: { events: [{}] }
		});
		expect(s).toMatchObject({ events: 1, routines: 0, categories: 0, templates: 0 });
	});
});

describe('backupFilename', () => {
	it('uses the local calendar date', () => {
		expect(backupFilename(new Date(2026, 11, 8, 23, 30))).toBe('calendhd-backup-2026-12-08.json');
	});
});

describe('last backup timestamp', () => {
	it('returns null without throwing when localStorage is unavailable', () => {
		expect(getLastBackupAt()).toBeNull();
		expect(() => setLastBackupAt(new Date())).not.toThrow();
	});
});

describe('last backup timestamp with storage', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('round-trips under calendhd.lastBackupAt', () => {
		const store = new Map<string, string>();
		vi.stubGlobal('localStorage', {
			getItem: (k: string) => store.get(k) ?? null,
			setItem: (k: string, v: string) => {
				store.set(k, v);
			}
		});
		const d = new Date('2026-12-08T19:30:00.000Z');
		setLastBackupAt(d);
		expect(store.get('calendhd.lastBackupAt')).toBe(d.toISOString());
		expect(getLastBackupAt()?.getTime()).toBe(d.getTime());
	});
});
