import PocketBase from 'pocketbase';
import type {
	BackupFile,
	CalendarEvent,
	CalendarSubscription,
	Category,
	DevicePushSubscription,
	ExternalEvent,
	ExternalEventPause,
	ExternalEventReminder,
	RecurrenceRule,
	RestoreResult,
	RoutineTemplate,
	Template,
	User,
	UserSettings
} from '#types';
// Import the module directly, not the $utils barrel — the barrel re-exports
// notifications.ts which imports back from this file (cycle).
import { baseIcalUid } from '#utils/externalEvents.js';

// PocketBase client singleton
let pb: PocketBase | null = null;

export function getPocketBase(): PocketBase {
	if (!pb) {
		// Use current origin in browser (works when PocketBase serves frontend)
		// Fall back to env var or localhost for SSR/dev
		const url =
			typeof window !== 'undefined'
				? window.location.origin
				: import.meta.env.VITE_POCKETBASE_URL || 'http://127.0.0.1:8090';
		pb = new PocketBase(url);
		// Disable auto-cancellation to prevent errors when multiple requests are made
		pb.autoCancellation(false);
	}
	return pb;
}

// Type-safe collection helpers
const collections = {
	users: () => getPocketBase().collection('users'),
	categories: () => getPocketBase().collection('categories'),
	templates: () => getPocketBase().collection('templates'),
	events: () => getPocketBase().collection('events'),
	calendar_subscriptions: () => getPocketBase().collection('calendar_subscriptions'),
	external_events: () => getPocketBase().collection('external_events'),
	external_event_pauses: () => getPocketBase().collection('external_event_pauses'),
	external_event_reminders: () => getPocketBase().collection('external_event_reminders'),
	user_settings: () => getPocketBase().collection('user_settings'),
	push_subscriptions: () => getPocketBase().collection('push_subscriptions'),
	scheduled_reminders: () => getPocketBase().collection('scheduled_reminders'),
	routine_templates: () => getPocketBase().collection('routine_templates')
};

// Auth helpers
export async function signInWithEmail(email: string, password: string): Promise<User> {
	const authData = await getPocketBase().collection('users').authWithPassword(email, password);
	return authData.record as unknown as User;
}

export function getCurrentUser(): User | null {
	const pb = getPocketBase();
	if (!pb.authStore.isValid) return null;
	return pb.authStore.record as unknown as User;
}

export function getAuthToken(): string | null {
	const pb = getPocketBase();
	return pb.authStore.isValid ? pb.authStore.token : null;
}

// Subscribe to auth changes
export function onAuthChange(callback: (user: User | null) => void): () => void {
	return getPocketBase().authStore.onChange(() => {
		callback(getCurrentUser());
	});
}

// Category API
export async function getCategories(): Promise<Category[]> {
	const records = await collections.categories().getFullList({
		sort: 'sort_order'
	});
	return records as unknown as Category[];
}

export async function createCategory(
	data: Omit<Category, 'id' | 'created' | 'updated' | 'user'>
): Promise<Category> {
	const user = getCurrentUser();
	if (!user) throw new Error('Not authenticated');

	const record = await collections.categories().create({
		...data,
		user: user.id
	});
	return record as unknown as Category;
}

export async function updateCategory(id: string, data: Partial<Category>): Promise<Category> {
	const record = await collections.categories().update(id, data);
	return record as unknown as Category;
}

export async function deleteCategory(id: string): Promise<void> {
	await collections.categories().delete(id);
}

// Template API
export async function getTemplates(): Promise<Template[]> {
	const records = await collections.templates().getFullList({
		sort: 'name'
	});
	return records as unknown as Template[];
}

export async function createTemplate(
	data: Omit<Template, 'id' | 'created' | 'updated' | 'user'>
): Promise<Template> {
	const user = getCurrentUser();
	if (!user) throw new Error('Not authenticated');

	const record = await collections.templates().create({
		...data,
		user: user.id
	});
	return record as unknown as Template;
}

export async function updateTemplate(
	id: string,
	// recurrence_rule: null clears the field (undefined would be dropped by
	// JSON serialization and leave the old rule in place)
	data: Partial<Omit<Template, 'recurrence_rule'>> & { recurrence_rule?: RecurrenceRule | null }
): Promise<Template> {
	const record = await collections.templates().update(id, data);
	return record as unknown as Template;
}

export async function deleteTemplate(id: string): Promise<void> {
	await collections.templates().delete(id);
}

// Routine Template API
export async function getRoutineTemplates(): Promise<RoutineTemplate[]> {
	const records = await collections.routine_templates().getFullList({
		sort: 'name'
	});
	return records as unknown as RoutineTemplate[];
}

export async function createRoutineTemplate(
	data: Omit<RoutineTemplate, 'id' | 'created' | 'updated' | 'user'>
): Promise<RoutineTemplate> {
	const user = getCurrentUser();
	if (!user) throw new Error('Not authenticated');

	const record = await collections.routine_templates().create({
		...data,
		user: user.id
	});
	return record as unknown as RoutineTemplate;
}

export async function updateRoutineTemplate(
	id: string,
	data: Partial<RoutineTemplate>
): Promise<RoutineTemplate> {
	const record = await collections.routine_templates().update(id, data);
	return record as unknown as RoutineTemplate;
}

export async function deleteRoutineTemplate(id: string): Promise<void> {
	await collections.routine_templates().delete(id);
}

// Realtime subscription for routines
export function subscribeToRoutineTemplates(
	callback: (action: 'create' | 'update' | 'delete', record: RoutineTemplate) => void
): () => void {
	collections.routine_templates().subscribe('*', (e) => {
		callback(e.action as 'create' | 'update' | 'delete', e.record as unknown as RoutineTemplate);
	});

	return () => {
		collections.routine_templates().unsubscribe('*');
	};
}

// Event API
export async function getEvents(startDate: Date, endDate: Date): Promise<CalendarEvent[]> {
	const user = getCurrentUser();
	if (!user) return [];

	// Filter by date range - PocketBase API rules handle user access.
	// Recurring events are stored as a single seed row; one whose start lies
	// before the range may still produce occurrences inside it, so recurring
	// seeds are fetched regardless of range start (occurrences never precede
	// the seed, so anything starting after the range stays excluded). The
	// store's displayEvents expands them into the visible occurrences.
	const rangeEnd = endDate.toISOString();
	const records = await collections.events().getFullList({
		filter: `(start_time >= "${startDate.toISOString()}" || recurrence_rule != null) && start_time <= "${rangeEnd}"`,
		sort: 'start_time',
		batch: 200
	});
	return records as unknown as CalendarEvent[];
}

// All paused events, regardless of date. The sidebar's "Paused events"
// section is the only way back to a paused event (they're hidden from every
// calendar view), so this deliberately ignores the view range.
export async function getPausedEvents(): Promise<CalendarEvent[]> {
	const user = getCurrentUser();
	if (!user) return [];

	const records = await collections.events().getFullList({
		filter: 'is_paused = true',
		sort: 'start_time',
		batch: 200
	});
	return records as unknown as CalendarEvent[];
}

export async function getEvent(id: string): Promise<CalendarEvent> {
	const record = await collections.events().getOne(id);
	return record as unknown as CalendarEvent;
}

export async function createEvent(
	data: Omit<CalendarEvent, 'id' | 'created' | 'updated' | 'user'>
): Promise<CalendarEvent> {
	const user = getCurrentUser();
	if (!user) throw new Error('Not authenticated');

	const payload = {
		...data,
		user: user.id
	};
	try {
		const record = await collections.events().create(payload);
		return record as unknown as CalendarEvent;
	} catch (error: any) {
		console.error('Failed to create event. Payload:', JSON.stringify(payload));
		console.error('PocketBase error details:', JSON.stringify(error?.data || error?.response));
		throw error;
	}
}

export async function updateEvent(
	id: string,
	data: Partial<CalendarEvent>
): Promise<CalendarEvent> {
	const record = await collections.events().update(id, data);
	return record as unknown as CalendarEvent;
}

export async function deleteEvent(id: string): Promise<void> {
	await collections.events().delete(id);
}

// Subscription API
export async function getSubscriptions(): Promise<CalendarSubscription[]> {
	const records = await collections.calendar_subscriptions().getFullList({
		sort: 'name'
	});
	return records as unknown as CalendarSubscription[];
}

export async function createSubscription(
	data: Omit<CalendarSubscription, 'id' | 'created' | 'updated' | 'user'>
): Promise<CalendarSubscription> {
	const user = getCurrentUser();
	if (!user) throw new Error('Not authenticated');

	const record = await collections.calendar_subscriptions().create({
		...data,
		user: user.id
	});
	return record as unknown as CalendarSubscription;
}

export async function updateSubscription(
	id: string,
	data: Partial<CalendarSubscription>
): Promise<CalendarSubscription> {
	const record = await collections.calendar_subscriptions().update(id, data);
	return record as unknown as CalendarSubscription;
}

export async function deleteSubscription(id: string): Promise<void> {
	await collections.calendar_subscriptions().delete(id);
}

// External events API
export async function getExternalEvents(startDate: Date, endDate: Date): Promise<ExternalEvent[]> {
	const user = getCurrentUser();
	if (!user) return [];

	const records = await collections.external_events().getFullList({
		filter: `user = "${user.id}" && start_time >= "${startDate.toISOString()}" && start_time <= "${endDate.toISOString()}"`,
		sort: 'start_time',
		expand: 'subscription'
	});
	return records as unknown as ExternalEvent[];
}

// Free-text search across local and external events, all time (not just the
// browsed range). `~` is a case-insensitive contains match; pb.filter() quotes
// the user's text and PocketBase escapes LIKE wildcards inside `~` values.
//
// Each collection is queried in two halves — upcoming (soonest first) and
// past (most recent first) — so the rows nearest to today always make the
// cut. A single "latest N" query would fill up with far-future feed rows
// (subscriptions often extend years ahead) and drop this week's matches.
// Recurring seeds count as upcoming regardless of their start (their
// occurrences may be), so a past seed can appear in both halves; the caller
// gets a de-duplicated list.
export async function searchEvents(
	query: string,
	limitPerGroup: number = 50
): Promise<{ events: CalendarEvent[]; externalEvents: ExternalEvent[] }> {
	const user = getCurrentUser();
	if (!user) return { events: [], externalEvents: [] };
	const pb = getPocketBase();
	const todayStart = new Date();
	todayStart.setHours(0, 0, 0, 0);
	const since = todayStart.toISOString();

	const localMatch = '(title ~ {:q} || description ~ {:q} || first_step ~ {:q})';
	const externalMatch = 'user = {:user} && (title ~ {:q} || description ~ {:q} || location ~ {:q})';
	const params = { q: query, user: user.id, since };

	const [localUpcoming, localPast, externalUpcoming, externalPast] = await Promise.all([
		collections.events().getList(1, limitPerGroup, {
			filter: pb.filter(
				`${localMatch} && (start_time >= {:since} || recurrence_rule != null)`,
				params
			),
			sort: 'start_time'
		}),
		collections.events().getList(1, limitPerGroup, {
			filter: pb.filter(`${localMatch} && start_time < {:since}`, params),
			sort: '-start_time'
		}),
		collections.external_events().getList(1, limitPerGroup, {
			filter: pb.filter(`${externalMatch} && start_time >= {:since}`, params),
			sort: 'start_time',
			expand: 'subscription'
		}),
		collections.external_events().getList(1, limitPerGroup, {
			filter: pb.filter(`${externalMatch} && start_time < {:since}`, params),
			sort: '-start_time',
			expand: 'subscription'
		})
	]);

	const dedupe = <T extends { id: string }>(rows: T[]): T[] => {
		const seen = new Set<string>();
		return rows.filter((row) => (seen.has(row.id) ? false : (seen.add(row.id), true)));
	};
	return {
		events: dedupe([...localUpcoming.items, ...localPast.items] as unknown as CalendarEvent[]),
		externalEvents: dedupe([
			...externalUpcoming.items,
			...externalPast.items
		] as unknown as ExternalEvent[])
	};
}

// User settings API
export async function getUserSettings(): Promise<UserSettings | null> {
	const user = getCurrentUser();
	if (!user) return null;

	try {
		const records = await collections.user_settings().getFullList({
			filter: `user = "${user.id}"`
		});
		return (records[0] as unknown as UserSettings) || null;
	} catch (error) {
		console.error('Failed to get user settings:', error);
		return null;
	}
}

export async function updateUserSettings(
	data: Partial<UserSettings>,
	existingId?: string
): Promise<UserSettings> {
	const user = getCurrentUser();
	if (!user) throw new Error('Not authenticated');

	// If we have an existing ID, try to update directly
	if (existingId) {
		try {
			const record = await collections.user_settings().update(existingId, data);
			return record as unknown as UserSettings;
		} catch (error: any) {
			// If record not found (404), fall through to create new
			if (error?.status !== 404) {
				throw error;
			}
			console.log('Settings record not found, will create new one');
		}
	}

	// Try to find existing settings
	const existing = await getUserSettings();
	if (existing) {
		const record = await collections.user_settings().update(existing.id, data);
		return record as unknown as UserSettings;
	}

	// Create new settings
	const payload = {
		...getDefaultSettings(),
		...data,
		user: user.id
	};
	try {
		const record = await collections.user_settings().create(payload);
		return record as unknown as UserSettings;
	} catch (error: any) {
		console.error('Failed to create user_settings. Payload:', JSON.stringify(payload));
		console.error('PocketBase error details:', JSON.stringify(error?.data || error?.response));
		throw error;
	}
}

// Default settings
export function getDefaultSettings(): Omit<UserSettings, 'id' | 'created' | 'updated' | 'user'> {
	return {
		default_view: 'week',
		week_starts_on: 1,
		time_format: '12h',
		theme: 'system',
		locale: 'en',
		color_palette: 'sage',
		default_reminders: [{ minutes_before: 10, type: 'notification' }],
		notification_sound: true,
		notify_new_events: false,
		timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
	};
}

// ─────────────────────────────────────────────────────────────────
// Device push subscriptions (one row per browser/device).
// Replaces the single user_settings.push_subscription blob — see
// pb_migrations/0007_push_subscriptions.js for context.
// ─────────────────────────────────────────────────────────────────

export async function getDevicePushSubscriptions(): Promise<DevicePushSubscription[]> {
	const user = getCurrentUser();
	if (!user) return [];
	const records = await collections.push_subscriptions().getFullList({
		filter: `user = "${user.id}"`,
		batch: 200
	});
	return records as unknown as DevicePushSubscription[];
}

// Upsert by endpoint: find any row with the same endpoint and update it,
// otherwise create a new one. The unique index on `endpoint` guarantees
// at most one row exists for any given browser+VAPID combo.
export async function upsertDevicePushSubscription(
	endpoint: string,
	p256dh: string,
	auth: string
): Promise<DevicePushSubscription> {
	const user = getCurrentUser();
	if (!user) throw new Error('Not authenticated');

	const lastSeen = new Date().toISOString();
	const escaped = endpoint.replace(/"/g, '\\"');
	const existing = await collections.push_subscriptions().getFullList({
		filter: `endpoint = "${escaped}"`,
		batch: 1
	});

	if (existing.length > 0) {
		const row = existing[0] as unknown as DevicePushSubscription;
		const updated = await collections.push_subscriptions().update(row.id, {
			user: user.id,
			p256dh,
			auth,
			last_seen: lastSeen
		});
		return updated as unknown as DevicePushSubscription;
	}

	const created = await collections.push_subscriptions().create({
		user: user.id,
		endpoint,
		p256dh,
		auth,
		last_seen: lastSeen
	});
	return created as unknown as DevicePushSubscription;
}

export async function deleteDevicePushSubscriptionByEndpoint(endpoint: string): Promise<void> {
	const escaped = endpoint.replace(/"/g, '\\"');
	const matches = await collections.push_subscriptions().getFullList({
		filter: `endpoint = "${escaped}"`,
		batch: 1
	});
	if (matches.length === 0) return;
	await collections.push_subscriptions().delete(matches[0].id);
}

// Get VAPID public key for Web Push subscription
export async function getVapidPublicKey(): Promise<string | null> {
	const pb = getPocketBase();
	try {
		const response = await pb.send('/api/calendhd/vapid-public-key', {
			method: 'GET'
		});
		return response.publicKey || null;
	} catch (error) {
		console.error('Failed to get VAPID public key:', error);
		return null;
	}
}

// Server-side push notification test
export async function testServerNotification(): Promise<{
	success: boolean;
	error?: string;
}> {
	const pb = getPocketBase();
	const response = await pb.send('/api/calendhd/test-notification', {
		method: 'POST'
	});
	return response;
}

// Backup & restore (custom routes in pb_hooks). Non-2xx responses throw a
// ClientResponseError whose .response.message carries the server message.
export async function fetchBackup(): Promise<BackupFile> {
	return getPocketBase().send<BackupFile>('/api/calendhd/backup', { method: 'GET' });
}

export async function restoreBackup(file: BackupFile): Promise<RestoreResult> {
	return getPocketBase().send<RestoreResult>('/api/calendhd/restore', {
		method: 'POST',
		body: file
	});
}

// Re-fetch an iCal subscription now (e.g. after a restore wiped external_events).
export async function syncSubscriptionNow(id: string): Promise<void> {
	await getPocketBase().send(`/api/subscriptions/${encodeURIComponent(id)}/sync`, {
		method: 'POST'
	});
}

// Realtime subscriptions
export function subscribeToEvents(
	callback: (action: 'create' | 'update' | 'delete', record: CalendarEvent) => void
): () => void {
	collections.events().subscribe('*', (e) => {
		callback(e.action as 'create' | 'update' | 'delete', e.record as unknown as CalendarEvent);
	});

	return () => {
		collections.events().unsubscribe('*');
	};
}

export function subscribeToCategories(
	callback: (action: 'create' | 'update' | 'delete', record: Category) => void
): () => void {
	collections.categories().subscribe('*', (e) => {
		callback(e.action as 'create' | 'update' | 'delete', e.record as unknown as Category);
	});

	return () => {
		collections.categories().unsubscribe('*');
	};
}

// External event pauses (keyed by subscription + BASE iCal uid — one row
// pauses a whole recurring series; survives sync's wipe-and-replace)

export async function getExternalEventPauses(): Promise<ExternalEventPause[]> {
	const user = getCurrentUser();
	if (!user) return [];
	const records = await collections.external_event_pauses().getFullList({
		filter: `user = "${user.id}"`,
		sort: 'title',
		batch: 200
	});
	return records as unknown as ExternalEventPause[];
}

export async function pauseExternalEvent(
	subscriptionId: string,
	icalUid: string,
	title: string
): Promise<ExternalEventPause> {
	const user = getCurrentUser();
	if (!user) throw new Error('Not authenticated');

	const baseUid = baseIcalUid(icalUid);
	const existing = await collections.external_event_pauses().getFullList({
		filter: `subscription = "${subscriptionId}" && ical_uid = "${baseUid.replace(/"/g, '\\"')}"`,
		batch: 1
	});
	if (existing.length > 0) {
		return existing[0] as unknown as ExternalEventPause;
	}

	const record = await collections.external_event_pauses().create({
		user: user.id,
		subscription: subscriptionId,
		ical_uid: baseUid,
		title
	});
	return record as unknown as ExternalEventPause;
}

export async function resumeExternalEvent(pauseId: string): Promise<void> {
	await collections.external_event_pauses().delete(pauseId);
}

// External event reminder overrides

export async function getExternalEventReminders(
	subscriptionId: string
): Promise<ExternalEventReminder[]> {
	const records = await collections.external_event_reminders().getFullList({
		filter: `subscription = "${subscriptionId}"`,
		batch: 200
	});
	return records as unknown as ExternalEventReminder[];
}

export async function upsertExternalEventReminderRemote(
	subscriptionId: string,
	icalUid: string,
	minutesBefore: number | null,
	disabled: boolean
): Promise<ExternalEventReminder> {
	const user = getCurrentUser();
	if (!user) throw new Error('Not authenticated');

	// Look up existing row for this (subscription, uid). Server-side filter
	// uses the unique index added by migration 0005.
	const existing = await collections.external_event_reminders().getFullList({
		filter: `subscription = "${subscriptionId}" && ical_uid = "${icalUid}"`,
		batch: 1
	});

	const payload = {
		user: user.id,
		subscription: subscriptionId,
		ical_uid: icalUid,
		minutes_before: minutesBefore,
		disabled
	};

	if (existing.length > 0) {
		const record = await collections.external_event_reminders().update(existing[0].id, payload);
		return record as unknown as ExternalEventReminder;
	}
	const record = await collections.external_event_reminders().create(payload);
	return record as unknown as ExternalEventReminder;
}

export async function deleteExternalEventReminderRemote(
	subscriptionId: string,
	icalUid: string
): Promise<void> {
	const user = getCurrentUser();
	if (!user) throw new Error('Not authenticated');

	const existing = await collections.external_event_reminders().getFullList({
		filter: `subscription = "${subscriptionId}" && ical_uid = "${icalUid}"`,
		batch: 1
	});
	if (existing.length > 0) {
		await collections.external_event_reminders().delete(existing[0].id);
	}
}
