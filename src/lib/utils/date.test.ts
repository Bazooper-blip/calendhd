import { describe, it, expect, beforeEach } from 'vitest';
import {
	setTimezone,
	setDateLocale,
	formatTime,
	formatDuration,
	formatTimeRange,
	formatMonthYear,
	formatDateMedium,
	formatDayOfWeek,
	formatRelativeTime,
	parseTimeToDate,
	getDaysInRange,
	getEventPosition,
	computeEventLanes,
	computeVisibleHourRange,
	isToday,
	isSameDay,
	isSameMonth,
	REMINDER_OPTIONS,
	deriveDurationMinutes,
	timeCrossesMidnight,
	addMinutesToTime,
	getWeekNumber
} from './date';

// Use a fixed timezone for reproducible tests
beforeEach(() => {
	setTimezone('UTC');
	setDateLocale('en');
});

describe('formatTime', () => {
	const date = new Date('2026-04-05T14:30:00Z');

	it('formats in 12h mode', () => {
		expect(formatTime(date, false)).toBe('2:30 PM');
	});

	it('formats in 24h mode', () => {
		expect(formatTime(date, true)).toBe('14:30');
	});

	it('formats midnight in 12h', () => {
		const midnight = new Date('2026-04-05T00:00:00Z');
		expect(formatTime(midnight, false)).toBe('12:00 AM');
	});

	it('formats midnight in 24h', () => {
		const midnight = new Date('2026-04-05T00:00:00Z');
		expect(formatTime(midnight, true)).toBe('00:00');
	});

	it('respects timezone setting', () => {
		setTimezone('America/New_York'); // UTC-4 in April (EDT)
		expect(formatTime(date, true)).toBe('10:30');
	});
});

describe('formatDuration', () => {
	it('formats minutes only', () => {
		expect(formatDuration(30)).toBe('30m');
		expect(formatDuration(45)).toBe('45m');
	});

	it('formats exact hours', () => {
		expect(formatDuration(60)).toBe('1h');
		expect(formatDuration(120)).toBe('2h');
	});

	it('formats hours and minutes', () => {
		expect(formatDuration(90)).toBe('1h 30m');
		expect(formatDuration(150)).toBe('2h 30m');
	});

	it('handles zero', () => {
		expect(formatDuration(0)).toBe('0m');
	});
});

describe('formatTimeRange', () => {
	const start = new Date('2026-04-05T09:00:00Z');
	const end = new Date('2026-04-05T10:30:00Z');

	it('formats range with start and end', () => {
		expect(formatTimeRange(start, end, true)).toBe('09:00 - 10:30');
	});

	it('formats start only when no end', () => {
		expect(formatTimeRange(start, undefined, true)).toBe('09:00');
	});

	it('uses 12h format', () => {
		expect(formatTimeRange(start, end, false)).toBe('9:00 AM - 10:30 AM');
	});
});

describe('formatDateMedium', () => {
	it('formats day, short month and year', () => {
		expect(formatDateMedium(new Date('2026-11-12T12:00:00Z'))).toBe('12 Nov 2026');
	});

	it('formats with Swedish locale', () => {
		setDateLocale('sv');
		expect(formatDateMedium(new Date('2026-11-12T12:00:00Z'))).toBe('12 nov. 2026');
	});

	it('uses the configured timezone for the calendar day', () => {
		setTimezone('Europe/Stockholm');
		expect(formatDateMedium(new Date('2026-11-12T23:30:00Z'))).toBe('13 Nov 2026');
	});
});

describe('formatMonthYear', () => {
	it('formats month and year', () => {
		const date = new Date('2026-04-15T12:00:00Z');
		expect(formatMonthYear(date)).toBe('April 2026');
	});

	it('formats with Swedish locale', () => {
		setDateLocale('sv');
		const date = new Date('2026-04-15T12:00:00Z');
		expect(formatMonthYear(date)).toBe('april 2026');
	});
});

describe('formatDayOfWeek', () => {
	it('formats full day name', () => {
		const sunday = new Date('2026-04-05T12:00:00Z'); // April 5, 2026 is a Sunday
		expect(formatDayOfWeek(sunday)).toBe('Sunday');
	});

	it('formats short day name', () => {
		const sunday = new Date('2026-04-05T12:00:00Z');
		expect(formatDayOfWeek(sunday, true)).toBe('Sun');
	});
});

describe('parseTimeToDate', () => {
	it('parses time string to Date', () => {
		const result = parseTimeToDate('2026-04-05', '14:30');
		expect(result.getHours()).toBe(14);
		expect(result.getMinutes()).toBe(30);
	});

	it('parses midnight', () => {
		const result = parseTimeToDate('2026-04-05', '00:00');
		expect(result.getHours()).toBe(0);
		expect(result.getMinutes()).toBe(0);
	});

	it('parses end of day', () => {
		const result = parseTimeToDate('2026-04-05', '23:59');
		expect(result.getHours()).toBe(23);
		expect(result.getMinutes()).toBe(59);
	});
});

describe('getDaysInRange', () => {
	it('returns array of days inclusive', () => {
		const start = new Date('2026-04-01');
		const end = new Date('2026-04-03');
		const days = getDaysInRange(start, end);
		expect(days).toHaveLength(3);
	});

	it('returns single day when start equals end', () => {
		const date = new Date('2026-04-05');
		expect(getDaysInRange(date, date)).toHaveLength(1);
	});

	it('returns 7 days for a week', () => {
		const start = new Date('2026-04-05');
		const end = new Date('2026-04-11');
		expect(getDaysInRange(start, end)).toHaveLength(7);
	});
});

describe('getEventPosition', () => {
	// Use local dates to avoid timezone offset issues with startOfDay
	it('calculates correct height for a 1-hour event', () => {
		const dayStart = new Date(2026, 3, 5); // April 5, local
		const start = new Date(2026, 3, 5, 12, 0); // noon local
		const end = new Date(2026, 3, 5, 13, 0); // 1pm local
		const pos = getEventPosition(start, end, dayStart);

		// 720min / 1440 * 100 = 50%
		expect(pos.top).toBeCloseTo(50, 1);
		// 60min / 1440 * 100 ≈ 4.17%
		expect(pos.height).toBeCloseTo(4.17, 1);
	});

	it('defaults to 1 hour when no end time', () => {
		const dayStart = new Date(2026, 3, 5);
		const start = new Date(2026, 3, 5, 10, 0);
		const pos = getEventPosition(start, undefined, dayStart);

		// 600min / 1440 * 100 ≈ 41.67%
		expect(pos.top).toBeCloseTo(41.67, 1);
		// Default 60min
		expect(pos.height).toBeCloseTo(4.17, 1);
	});

	it('enforces minimum height for short events', () => {
		const dayStart = new Date(2026, 3, 5);
		const start = new Date(2026, 3, 5, 10, 0);
		const end = new Date(2026, 3, 5, 10, 5); // 5 minutes
		const pos = getEventPosition(start, end, dayStart);

		expect(pos.height).toBe(3.125);
	});

	it('positions event at start of day at top=0', () => {
		const dayStart = new Date(2026, 3, 5);
		const start = new Date(2026, 3, 5, 0, 0);
		const end = new Date(2026, 3, 5, 1, 0);
		const pos = getEventPosition(start, end, dayStart);

		expect(pos.top).toBe(0);
		expect(pos.height).toBeCloseTo(4.17, 1);
	});

	it('height is proportional to duration', () => {
		const dayStart = new Date(2026, 3, 5);
		const start = new Date(2026, 3, 5, 8, 0);

		const pos2h = getEventPosition(start, new Date(2026, 3, 5, 10, 0), dayStart);
		const pos4h = getEventPosition(start, new Date(2026, 3, 5, 12, 0), dayStart);

		// 4h should be exactly 2x the height of 2h (both above min height)
		expect(pos4h.height).toBeCloseTo(pos2h.height * 2, 1);
	});
});

describe('computeEventLanes', () => {
	const at = (h: number, m = 0) => new Date(2026, 3, 5, h, m);

	it('gives non-overlapping events full width', () => {
		const lanes = computeEventLanes([
			{ start: at(9), end: at(10) },
			{ start: at(11), end: at(12) }
		]);
		expect(lanes).toEqual([
			{ lane: 0, laneCount: 1 },
			{ lane: 0, laneCount: 1 }
		]);
	});

	it('splits two simultaneous events into two lanes', () => {
		const lanes = computeEventLanes([
			{ start: at(10), end: at(11) },
			{ start: at(10, 15), end: at(11, 15) }
		]);
		expect(lanes[0]).toEqual({ lane: 0, laneCount: 2 });
		expect(lanes[1]).toEqual({ lane: 1, laneCount: 2 });
	});

	it('keeps input order independent of chronological order', () => {
		const lanes = computeEventLanes([
			{ start: at(10, 30), end: at(11) },
			{ start: at(10), end: at(12) }
		]);
		// Second input item starts earlier and is longer → lane 0
		expect(lanes[1]).toEqual({ lane: 0, laneCount: 2 });
		expect(lanes[0]).toEqual({ lane: 1, laneCount: 2 });
	});

	it('three-way overlap gets three lanes', () => {
		const lanes = computeEventLanes([
			{ start: at(10), end: at(12) },
			{ start: at(10, 30), end: at(11, 30) },
			{ start: at(11), end: at(13) }
		]);
		expect(lanes.map((l) => l.laneCount)).toEqual([3, 3, 3]);
		expect(new Set(lanes.map((l) => l.lane)).size).toBe(3);
	});

	it('reuses a freed lane after an event ends', () => {
		const lanes = computeEventLanes([
			{ start: at(9), end: at(12) },
			{ start: at(9), end: at(10) },
			{ start: at(10, 30), end: at(11, 30) }
		]);
		// Third event starts after the second ended → shares its lane
		expect(lanes[2].lane).toBe(lanes[1].lane);
		expect(lanes.map((l) => l.laneCount)).toEqual([2, 2, 2]);
	});

	it('separate clusters do not affect each other lane counts', () => {
		const lanes = computeEventLanes([
			{ start: at(9), end: at(10) },
			{ start: at(9), end: at(10) },
			{ start: at(14), end: at(15) }
		]);
		expect(lanes[0].laneCount).toBe(2);
		expect(lanes[1].laneCount).toBe(2);
		expect(lanes[2]).toEqual({ lane: 0, laneCount: 1 });
	});

	it('treats visually-overlapping short events as overlapping (45 min footprint)', () => {
		// 15-min events 15 minutes apart: disjoint in time, but each is drawn
		// at ≥45 min tall so they collide on screen
		const lanes = computeEventLanes([
			{ start: at(10, 0), end: at(10, 15) },
			{ start: at(10, 30), end: at(10, 45) }
		]);
		expect(lanes[0].laneCount).toBe(2);
		expect(lanes[0].lane).not.toBe(lanes[1].lane);
	});

	it('applies the 60-min default footprint to events without an end', () => {
		const lanes = computeEventLanes([
			{ start: at(10) },
			{ start: at(10, 45), end: at(11, 45) }
		]);
		expect(lanes[0].laneCount).toBe(2);
	});

	it('handles empty input', () => {
		expect(computeEventLanes([])).toEqual([]);
	});
});

describe('isToday', () => {
	it('returns true for today', () => {
		expect(isToday(new Date())).toBe(true);
	});

	it('returns false for yesterday', () => {
		const yesterday = new Date();
		yesterday.setDate(yesterday.getDate() - 1);
		expect(isToday(yesterday)).toBe(false);
	});
});

describe('isSameDay', () => {
	it('returns true for same day', () => {
		const a = new Date('2026-04-05T09:00:00Z');
		const b = new Date('2026-04-05T21:00:00Z');
		expect(isSameDay(a, b)).toBe(true);
	});

	it('returns false for different days', () => {
		const a = new Date('2026-04-05T09:00:00Z');
		const b = new Date('2026-04-06T09:00:00Z');
		expect(isSameDay(a, b)).toBe(false);
	});

	it('handles timezone edge cases', () => {
		setTimezone('America/New_York');
		// April 5 23:00 UTC = April 5 19:00 ET — same day
		const a = new Date('2026-04-05T23:00:00Z');
		// April 6 03:00 UTC = April 5 23:00 ET — still same day
		const b = new Date('2026-04-06T03:00:00Z');
		expect(isSameDay(a, b)).toBe(true);
	});
});

describe('isSameMonth', () => {
	it('returns true for same month', () => {
		const a = new Date('2026-04-01T00:00:00Z');
		const b = new Date('2026-04-30T23:59:59Z');
		expect(isSameMonth(a, b)).toBe(true);
	});

	it('returns false for different months', () => {
		const a = new Date('2026-04-30T00:00:00Z');
		const b = new Date('2026-05-01T00:00:00Z');
		expect(isSameMonth(a, b)).toBe(false);
	});
});

describe('REMINDER_OPTIONS', () => {
	it('has correct i18n keys for all values', () => {
		expect(REMINDER_OPTIONS).toHaveLength(9);
		expect(REMINDER_OPTIONS[0]).toEqual({ value: 0, i18nKey: 'reminder.atTime' });
		expect(REMINDER_OPTIONS[8]).toEqual({ value: 2880, i18nKey: 'reminder.2days' });
	});

	it('has strictly increasing values', () => {
		for (let i = 1; i < REMINDER_OPTIONS.length; i++) {
			expect(REMINDER_OPTIONS[i].value).toBeGreaterThan(REMINDER_OPTIONS[i - 1].value);
		}
	});

	it('all have i18nKey property', () => {
		for (const opt of REMINDER_OPTIONS) {
			expect(opt.i18nKey).toBeDefined();
			expect(opt.i18nKey).toMatch(/^reminder\./);
		}
	});
});

describe('formatRelativeTime', () => {
	it('renders English relative times with the en locale', () => {
		const date = new Date(Date.now() - 18 * 60 * 1000);
		expect(formatRelativeTime(date)).toBe('18 minutes ago');
	});

	it('renders Swedish relative times when the app locale is sv', () => {
		setDateLocale('sv');
		const date = new Date(Date.now() - 18 * 60 * 1000);
		expect(formatRelativeTime(date)).toBe('18 minuter sedan');
	});
});

describe('deriveDurationMinutes', () => {
	it('computes a same-day duration', () => {
		expect(deriveDurationMinutes('09:00', '10:30')).toBe(90);
	});

	it('computes a cross-midnight duration', () => {
		expect(deriveDurationMinutes('23:00', '01:00')).toBe(120);
	});

	it('returns 0 for equal times', () => {
		expect(deriveDurationMinutes('09:00', '09:00')).toBe(0);
	});
});

describe('timeCrossesMidnight', () => {
	it('is false for a same-day range', () => {
		expect(timeCrossesMidnight('09:00', '17:00')).toBe(false);
	});

	it('is true when end is before start', () => {
		expect(timeCrossesMidnight('23:00', '01:00')).toBe(true);
	});

	it('is false for equal times', () => {
		expect(timeCrossesMidnight('09:00', '09:00')).toBe(false);
	});
});

describe('addMinutesToTime', () => {
	it('adds within the day', () => {
		expect(addMinutesToTime('09:00', 60)).toBe('10:00');
		expect(addMinutesToTime('09:45', 30)).toBe('10:15');
	});

	it('wraps past midnight', () => {
		expect(addMinutesToTime('23:30', 60)).toBe('00:30');
	});

	it('handles negative shifts', () => {
		expect(addMinutesToTime('00:15', -30)).toBe('23:45');
	});
});

describe('getWeekNumber', () => {
	it('uses ISO 8601 numbering when the week starts on Monday', () => {
		// Tue Sep 1 2026 falls in ISO week 36
		expect(getWeekNumber(new Date(2026, 8, 1), 1)).toBe(36);
	});

	it('assigns late-December days to ISO week 1 of the next year', () => {
		// Mon Dec 29 2025 starts ISO week 1 of 2026
		expect(getWeekNumber(new Date(2025, 11, 29), 1)).toBe(1);
	});

	it('numbers weeks from the week containing Jan 1 when the week starts on Sunday', () => {
		// Thu Jan 1 2026 is in week 1 (Dec 28 - Jan 3); Sun Jan 4 starts week 2
		expect(getWeekNumber(new Date(2026, 0, 1), 0)).toBe(1);
		expect(getWeekNumber(new Date(2026, 0, 4), 0)).toBe(2);
	});

	it('respects a Saturday week start', () => {
		// Fri Jan 2 2026 is in the week Dec 27 - Jan 2, which contains Jan 1
		expect(getWeekNumber(new Date(2026, 0, 2), 6)).toBe(1);
	});
});

describe('computeVisibleHourRange', () => {
	const at = (h: number, m = 0, d = 5) => new Date(2026, 3, d, h, m);

	it('falls back to the default window for an empty week', () => {
		expect(computeVisibleHourRange([])).toEqual({ startHour: 7, endHour: 21 });
	});

	it('keeps the default window when every event fits inside it', () => {
		expect(computeVisibleHourRange([{ start: at(9), end: at(17) }])).toEqual({
			startHour: 7,
			endHour: 21
		});
	});

	it('widens to the earliest start and latest end, rounded to whole hours', () => {
		expect(
			computeVisibleHourRange([
				{ start: at(5, 30), end: at(6) },
				{ start: at(21, 15), end: at(22, 10) }
			])
		).toEqual({ startHour: 5, endHour: 23 });
	});

	it('uses the same footprint as getEventPosition (no end = 60 min, at least 45 min)', () => {
		expect(computeVisibleHourRange([{ start: at(21, 30) }])).toEqual({ startHour: 7, endHour: 23 });
		expect(computeVisibleHourRange([{ start: at(20, 50), end: at(20, 55) }])).toEqual({
			startHour: 7,
			endHour: 22
		});
	});

	it('clamps events that run past midnight to the end of the day', () => {
		expect(computeVisibleHourRange([{ start: at(23), end: at(1, 0, 6) }])).toEqual({
			startHour: 7,
			endHour: 24
		});
	});

	it('includes the current time so the now line is always visible', () => {
		expect(computeVisibleHourRange([], { now: at(2, 40) })).toEqual({ startHour: 2, endHour: 21 });
		expect(computeVisibleHourRange([], { now: at(23, 5) })).toEqual({ startHour: 7, endHour: 24 });
	});

	it('accepts a custom default window', () => {
		expect(computeVisibleHourRange([], { defaultStart: 8, defaultEnd: 18 })).toEqual({
			startHour: 8,
			endHour: 18
		});
	});
});
