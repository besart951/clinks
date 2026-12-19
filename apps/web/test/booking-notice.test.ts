import assert from 'node:assert/strict';
import { afterEach, it, vi } from 'vitest';
import { BookingRequestError, remotePublicBooking } from '../src/lib/data/public-booking.ts';
import { bookingNotice } from '../src/lib/features/booking/booking-notice.ts';

afterEach(() => {
	vi.unstubAllGlobals();
});

it('translates a public API error again without sending the code again', async () => {
	let locale = 'de-CH';
	const t = (key: string) =>
		key === 'error.ws.invalid_code' ? (locale === 'de-CH' ? 'Ungültiger Code' : 'Invalid code') : key;
	const request = vi.fn(async () =>
		Response.json({ error: { code: 'error.ws.invalid_code', message: 'Ungültiger Code' } }, { status: 400 }),
	);
	vi.stubGlobal('fetch', request);
	const repo = remotePublicBooking('https://booking.example.invalid', { t, locale: () => locale });
	const failure: unknown = await repo.confirm('practice', 'hold', '111111').catch((cause: unknown) => cause);
	assert.ok(failure instanceof BookingRequestError);
	const notice = () => bookingNotice(failure, t);
	assert.equal(notice(), 'Ungültiger Code');
	locale = 'en-US';
	assert.equal(notice(), 'Invalid code');
	assert.equal(request.mock.calls.length, 1);
});

it('keeps an unknown API message and translates the unavailable state for network errors', () => {
	const t = (key: string) => (key === 'error.ws.unavailable' ? 'Temporarily unavailable' : key);
	assert.equal(
		bookingNotice(new BookingRequestError(409, 'One slot has changed', 'error.new_condition'), t),
		'One slot has changed',
	);
	assert.equal(bookingNotice(new Error('fetch failed'), t), 'Temporarily unavailable');
});
