import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { recordToRow, rowToRecord, uploadToFields, type SqliteRow } from '../src/mapping.ts';

describe('row mapping', () => {
	it('round-trips json, booleans, dates and optional fields', () => {
		const record = {
			id: 'p1',
			tenantId: 't1',
			revision: 2,
			createdAt: '2026-11-22T10:00:00.000Z',
			updatedAt: '2026-11-22T10:00:00.000Z',
			kind: 'person',
			displayName: 'Lea Muster',
			language: 'de',
			labels: ['l1'],
			notes: '',
			newsletterConsentAt: null,
			reminders: true,
			archived: true,
		};
		const row: SqliteRow = { id: 'p1', ...recordToRow('parties', record) };
		assert.equal(row.archived, 1);
		assert.equal(row.reminders, 1);
		assert.equal(row.labels, '["l1"]');
		assert.deepEqual(rowToRecord('parties', row), record);
	});

	it('uploads and clears a visit interval together with its weekday selection', () => {
		for (const fields of [
			{ intervalDays: 8, intervalWeeks: null, weekdays: [] },
			{ intervalDays: null, intervalWeeks: 3, weekdays: [1, 3] },
		]) {
			const row = recordToRow('spitex_visit_needs', fields);
			assert.deepEqual(row, {
				interval_days: fields.intervalDays,
				interval_weeks: fields.intervalWeeks,
				weekdays: JSON.stringify(fields.weekdays),
			});
			assert.deepEqual(uploadToFields('spitex_visit_needs', row), { fields, unknown: [] });
		}
	});

	it('maps renamed columns and leaves out fields the table does not sync', () => {
		const row = recordToRow('appointments', { start: 'a', end: 'b', somethingLocal: 1 });
		assert.deepEqual(row, { starts_at: 'a', ends_at: 'b' });
	});

	it('reads upload data, ignores server columns and reports unknown ones', () => {
		const { fields, unknown } = uploadToFields('parties', {
			archived: 0,
			labels: '["a"]',
			newsletter: 'subscribed',
			tenant_id: 'x',
			revision: 9,
			password: 'x',
		});
		assert.deepEqual(fields, { archived: false, labels: ['a'] });
		assert.deepEqual(unknown, ['password']);
	});

	it('keeps explicit null on non-optional nullable columns while omitting optional ones', () => {
		const party = rowToRecord<Record<string, unknown>>('parties', {
			id: 'p1',
			kind: 'person',
			newsletter: null,
			language: null,
		});
		assert.equal('newsletter' in party, false);
		assert.equal(party.language, null);

		const person = rowToRecord<Record<string, unknown>>('party_people', {
			id: 'p1',
			party_id: 'p1',
			birthday: null,
		});
		assert.equal(person.birthday, null);

		const appointment = rowToRecord<Record<string, unknown>>('appointments', {
			id: 'a1',
			service: null,
			series_id: null,
		});
		assert.equal(appointment.service, null);
		assert.equal(appointment.seriesId, null);

		const mail = rowToRecord<Record<string, unknown>>('mails', {
			id: 'm1',
			message_id: null,
			delivery: null,
		});
		assert.equal(mail.messageId, null);
		assert.equal(mail.delivery, null);
	});

	it('rejects empty strings, booleans and non-integers for integer columns', () => {
		for (const bad of ['', '   ', 'abc', 1.5, true, false]) {
			const { fields, unknown } = uploadToFields('expenses', { amount: bad });
			assert.deepEqual(fields, {});
			assert.deepEqual(unknown, ['amount']);
		}
	});

	it('round-trips real GPS coordinates and rejects invalid values', () => {
		const record = {
			id: 'b1',
			tenantId: 't1',
			revision: 1,
			createdAt: '2026-11-22T08:00:00.000Z',
			updatedAt: '2026-11-22T08:00:00.000Z',
			userId: 'u1',
			date: '2026-11-22',
			startsAt: '2026-11-22T08:00:00.000Z',
			endsAt: '2026-11-22T12:00:00.000Z',
			kind: 'work',
			note: '',
			startLat: 47.136812,
			startLng: 7.246734,
			startAccuracyM: 14,
			endLat: 47.139105,
			endLng: 7.251208,
			endAccuracyM: 22,
		};
		const row: SqliteRow = { id: 'b1', ...recordToRow('work_time_blocks', record) };
		assert.equal(row.start_lat, 47.136812);
		assert.equal(row.start_lng, 7.246734);
		assert.equal(row.start_accuracy_m, 14);
		assert.deepEqual(rowToRecord('work_time_blocks', row), record);

		for (const bad of ['', '   ', 'abc', Number.NaN, Number.POSITIVE_INFINITY, true, false]) {
			const { fields, unknown } = uploadToFields('work_time_blocks', { start_lat: bad });
			assert.deepEqual(fields, {});
			assert.deepEqual(unknown, ['start_lat']);
		}
	});
});
