import { it, expect, vi } from 'vitest';
import { newId } from '@clinks/domain/ids';
import type { OfferManagement } from '@clinks/contracts/media-offers';
import { offerDraft, parseOffer } from '../src/lib/features/media/offer-draft.ts';
import { OfferManagerModel } from '../src/lib/features/media/offer-manager.svelte.ts';

const choice = { id: newId<string>(), kind: 'video' as const, title: 'Warm up' };
const data: OfferManagement = { choices: [choice], merchants: [{ id: newId(), seller: 'Practice' }], offers: [] };
const row = { id: newId<string>(), revision: 1 };
const overview = { ...data, subscriptions: [{ id: row.id, count: 2 }], playlists: ['Back'] };
function setup() {
	const session = { scopeVersion: 0 };
	const mediaOffers = {
		list: vi.fn(async (): Promise<OfferManagement> => overview),
		save: vi.fn(async (): Promise<OfferManagement> => overview),
		pause: vi.fn(async (): Promise<OfferManagement> => overview),
		subscription: vi.fn(async (): Promise<OfferManagement> => overview),
	};
	const model = new OfferManagerModel({ mediaOffers, session, message: () => 'offline' }, 'physio');
	return { session, mediaOffers, model };
}

it('reuses a stable version on retry and validates price, items and validity', () => {
	const form = offerDraft({ ...data, version: choice.id }, null);
	expect(form.title).toBe(choice.title);
	expect(parseOffer(form, data.choices).success).toBe(false);
	form.terms = 'Instructions';
	form.price = 12.34;
	const first = parseOffer(form, data.choices);
	expect(first.data).toMatchObject({ amountRappen: 1234, items: [{ id: choice.id, kind: choice.kind }] });
	expect(parseOffer(form, data.choices).data).toEqual(first.data);
	form.from = '2026-04-03T10:00';
	form.until = form.from;
	expect(parseOffer(form, data.choices).success).toBe(false);
});
it('uses the returned overview without a redundant read and prevents duplicate changes', async () => {
	const { model, mediaOffers } = setup();
	await model.load();
	await Promise.all([model.toggleSubscription(row), model.toggleSubscription(row)]);
	expect(mediaOffers.subscription).toHaveBeenCalledExactlyOnceWith('physio', { ...row, enabled: true });
	expect(model.data).toEqual(overview);
	expect(mediaOffers.list).toHaveBeenCalledOnce();
});
it('restores subscription counts when a server only provides them in the list', async () => {
	const { mediaOffers, model } = setup();
	await model.load();
	mediaOffers.pause.mockResolvedValueOnce(data);
	await model.togglePause({ ...row, paused: false });
	expect(mediaOffers.list).toHaveBeenCalledTimes(2);
	expect(model.data?.subscriptions).toEqual(overview.subscriptions);
});
it('discards a late subscription response after a tenant change', async () => {
	const { session, model, mediaOffers } = setup();
	const result = model.toggleSubscription(row);
	session.scopeVersion++;
	await result;
	expect(model.data).toBeNull();
	expect(mediaOffers.list).not.toHaveBeenCalled();
});
