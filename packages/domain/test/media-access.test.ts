import { expect, it } from 'vitest';
import { decideMediaAccess, type MediaGrantWindow } from '../src/media/media-access.ts';

const asset = { blocked: false, free: false, personal: true, paid: true };
const now = new Date('2030-01-01T12:00Z'),
	endsAt = new Date('2030-02-01T00:00Z');
const grant: MediaGrantWindow = { source: 'personal', startsAt: now, endsAt, revokedAt: null };
it('gives publicly enabled playback only to explicitly free content and always honors a block', () => {
	expect(decideMediaAccess(null, true, [grant], now).allowed).toBe(false);
	expect(decideMediaAccess(asset, true, [], now).allowed).toBe(false);
	expect(decideMediaAccess({ ...asset, free: true }, false, [], now).allowed).toBe(false);
	expect(decideMediaAccess({ ...asset, free: true }, true, [], now)).toEqual({ allowed: true, validUntil: null });
	expect(decideMediaAccess({ ...asset, free: true, blocked: true }, true, [grant], now)).toEqual({ allowed: false });
});
it('uses independent half-open periods for each eligible source', () => {
	const short = new Date(+now + 60000),
		paid = { ...grant, source: 'paid' as const, endsAt: short };
	expect(decideMediaAccess(asset, false, [grant, paid], now)).toEqual({ allowed: true, validUntil: endsAt });
	expect(decideMediaAccess(asset, false, [{ ...paid, revokedAt: now }, grant], now)).toEqual({
		allowed: true,
		validUntil: endsAt,
	});
	expect(decideMediaAccess({ ...asset, personal: false }, false, [grant, paid], now)).toEqual({
		allowed: true,
		validUntil: short,
	});
	expect(decideMediaAccess(asset, false, [grant], endsAt).allowed).toBe(false);
	expect(decideMediaAccess(asset, false, [grant], new Date(+now - 1)).allowed).toBe(false);
});
