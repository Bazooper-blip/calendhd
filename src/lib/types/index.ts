// Base types for PocketBase records
export interface BaseRecord {
	id: string;
	created: string;
	updated: string;
}

// User type (from PocketBase auth)
export interface User extends BaseRecord {
	email: string;
	name: string;
	avatar?: string;
}

// Category for organizing events
export interface Category extends BaseRecord {
	user: string;
	name: string;
	color: string; // hex color
	icon?: string;
	sort_order: number;
}

// Template for quick event creation
export interface Template extends BaseRecord {
	user: string;
	name: string;
	category?: string;
	default_duration_minutes: number;
	default_is_all_day: boolean;
	default_start_time?: string; // HH:mm (24h); with end time, prefills events from this template
	default_end_time?: string; // HH:mm (24h)
	default_reminders: ReminderConfig[];
	description?: string;
	icon?: string;
	color_override?: string;
	recurrence_rule?: RecurrenceRule; // events created from this template repeat like this
}

// Energy level for events and routine steps
export type EnergyLevel = 'low' | 'medium' | 'high';

// Individual step within a routine template
export interface RoutineStep {
	title: string;
	duration_minutes: number;
	icon?: string;
	category?: string;
	energy_level?: EnergyLevel;
	timing_mode?: 'fixed' | 'flexible';
}

// Routine schedule (which days and what time)
export interface RoutineSchedule {
	days: ('mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun')[];
	time: string; // HH:mm format (24h)
}

// Routine template (PocketBase server record)
export interface RoutineTemplate extends BaseRecord {
	user: string;
	name: string;
	steps: RoutineStep[];
	schedule: RoutineSchedule;
	is_active: boolean;
	color?: string;
	icon?: string;
	target_end_time?: string;
}

// Event recurrence configuration
export interface RecurrenceRule {
	frequency: 'daily' | 'every_other_day' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';
	interval?: number;
	end_date?: string;
	count?: number;
	days_of_week?: number[]; // 0-6 for Sunday-Saturday
}

// Reminder configuration
export interface ReminderConfig {
	minutes_before: number;
	type: 'notification' | 'email';
}

// Calendar event
export interface CalendarEvent extends BaseRecord {
	user: string;
	category?: string;
	title: string;
	description?: string;
	first_step?: string; // optional "first physical action" — what to actually start doing
	start_time: string; // ISO datetime
	end_time?: string; // ISO datetime (optional)
	is_all_day: boolean;
	is_task?: boolean; // if true, shows checkbox and can be marked complete
	icon?: string;
	color_override?: string;
	recurrence_rule?: RecurrenceRule;
	is_paused?: boolean; // paused (recurring) events stay saved but are hidden from all views and skip reminders
	routine_template?: string; // relation to routine_templates
	routine_step_index?: number; // 0-based index of the step within the routine
	energy_level?: EnergyLevel;
	reminders: ReminderConfig[];
	completed_at?: string; // when task was completed
}

// Calendar subscription (for remote iCal feeds)
export interface CalendarSubscription extends BaseRecord {
	user: string;
	name: string;
	url: string;
	color_override?: string;
	refresh_interval_minutes: number;
	last_refreshed?: string;
	is_active: boolean;
	error_message?: string;
	reminders_enabled?: boolean;
	default_reminder_minutes?: number;
}

// External event from subscription (read-only)
export interface ExternalEvent extends BaseRecord {
	user: string;
	subscription: string;
	uid: string; // iCal UID
	title: string;
	description?: string;
	start_time: string;
	end_time?: string;
	is_all_day: boolean;
	location?: string;
	recurrence_rule?: RecurrenceRule;
}

// Paused external event/series, keyed by (subscription, BASE iCal UID) so it
// survives the wipe-and-replace done by subscription sync and covers every
// occurrence of a recurring series (occurrence uids are "<uid>::<stamp>").
// `title` is a display snapshot for the sidebar's "Paused events" list.
export interface ExternalEventPause extends BaseRecord {
	user: string;
	subscription: string;
	ical_uid: string;
	title?: string;
}

// Per-external-event reminder override, keyed by stable iCal UID so it
// survives the wipe-and-replace done by subscription sync.
export interface ExternalEventReminder extends BaseRecord {
	user: string;
	subscription: string;
	ical_uid: string;
	minutes_before?: number; // undefined → use the subscription default
	disabled?: boolean;
}

// One row per browser/device that has opted in to push notifications.
// Replaces the single `user_settings.push_subscription` JSON blob — that
// blob was overwritten on every device's first subscribe, so only the
// last device ever received reminders. Keyed by the unique Web Push
// `endpoint` (stable per browser+VAPID combo).
export interface DevicePushSubscription extends BaseRecord {
	user: string;
	endpoint: string;
	p256dh: string;
	auth: string;
	last_seen?: string;
}

// User settings
export interface UserSettings extends BaseRecord {
	user: string;
	default_view: 'day' | 'week' | 'month';
	week_starts_on: 0 | 1 | 6; // Sunday, Monday, Saturday
	time_format: '12h' | '24h';
	theme: 'light' | 'dark' | 'system';
	locale: string; // e.g., 'en', 'sv'
	color_palette: 'sage' | 'ocean' | 'lavender' | 'rose' | 'amber' | 'teal';
	default_reminders: ReminderConfig[];
	notification_sound: boolean;
	notify_new_events?: boolean; // push to all devices when a local event is created (opt-in)
	timezone: string;
}

// Calendar view event (expanded for display)
export interface DisplayEvent {
	id: string;
	title: string;
	start: Date;
	// For open-ended events (no stored end_time) this is the *resolved* end:
	// the next timed event's start that day, or end of day — see
	// resolveOpenEndedEvents(). is_open_ended marks those so time labels
	// can say "from 12:30" instead of showing the synthetic end.
	end?: Date;
	is_open_ended?: boolean;
	is_all_day: boolean;
	is_task: boolean;
	is_completed: boolean;
	color: string;
	icon?: string;
	category_name?: string;
	is_external: boolean;
	subscription_name?: string;
	routine_template?: string;
	routine_step_index?: number;
	routine_group_name?: string;
	energy_level?: EnergyLevel;
	original_event: CalendarEvent | ExternalEvent;
}

// Form data types
export interface EventFormData {
	title: string;
	description?: string;
	first_step?: string; // ADHD: optional "first physical action"
	start_date: string;
	start_time?: string;
	end_date?: string;
	end_time?: string;
	// Existing timed event with no stored end ("don't know how long") — set
	// by the edit page so the form shows the "No end time" toggle on.
	open_ended?: boolean;
	is_all_day: boolean;
	is_task: boolean;
	category?: string;
	color_override?: string;
	icon?: string;
	reminders: ReminderConfig[];
	recurrence_rule?: RecurrenceRule;
	is_paused?: boolean;
}

// Backup & restore (GET /api/calendhd/backup, POST /api/calendhd/restore)
export interface BackupFile {
	format: 'calendhd-backup';
	version: number;
	exported_at: string;
	schema?: string;
	collections: Record<string, Array<Record<string, unknown>>>;
}

export interface RestoreSkipped {
	collection: string;
	id: string;
	label: string;
	reason: string;
}

export interface RestoreResult {
	ok: true;
	counts: Record<string, number>;
	skipped: RestoreSkipped[];
	cleared: number;
	/** Set when the data was restored but a post-commit step (e.g. a record hook) failed. */
	warning?: string;
}

export interface BackupSummary {
	exportedAt: Date;
	events: number;
	routines: number;
	categories: number;
	templates: number;
}
