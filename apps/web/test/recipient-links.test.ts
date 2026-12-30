import { newId, type InvitationId } from '@clinks/domain/ids';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiClient } from '../src/lib/data/api-client.ts';
import { remoteDocumentSharing, remoteSharedFiles } from '../src/lib/data/documents/shares.ts';
import { remoteInvoiceLinks } from '../src/lib/data/finance/invoice-delivery.ts';
import { remoteNewsletterSignup, remoteNewsletterUnsubscribe } from '../src/lib/data/newsletter/recipient.ts';
import { remoteNewsletterConsents, remoteNewsletterForms } from '../src/lib/data/newsletter/remote.ts';
import { demoUnsubscribeToken } from '../src/lib/demo/newsletter/unsubscribe.ts';
import { setup } from './support/demo.ts';

it.each(['invoice', 'file', 'subscription', 'confirmation', 'unsubscribe', 'invitation'] as const)(
	'resolves the %s token while a different workspace is being restored',
	async (kind) => {
		const env = setup();
		const [load, serverCode] = (
			{
				invoice: [() => env.invoiceSends.linkDetails('missing'), 'error.ws.invoice_link_invalid'],
				file: [() => env.documentShares.details('missing'), 'error.ws.share_invalid'],
				subscription: [() => env.newsletterForms.form('missing'), 'error.ws.newsletter_form_unknown'],
				confirmation: [() => env.newsletterForms.confirm('missing'), 'error.ws.newsletter_link_invalid'],
				unsubscribe: [() => env.newsletterConsents.unsubscribeView('missing'), 'error.ws.newsletter_link_invalid'],
				invitation: [() => env.account.invitationDetails(newId<InvitationId>()), 'error.invitation_invalid'],
			} as const
		)[kind];
		const result = load();
		env.as('besi@stille.ch', 'Stille Physio');
		await expect(result).rejects.toMatchObject({ code: 'not_found', serverCode });
	},
);

it('keeps the offline simulation for recipients', async () => {
	const env = setup({ offline: true });
	await expect(env.documentShares.open('missing')).rejects.toMatchObject({ code: 'offline' });
});

it('never grants pending workspace operations the rights of the person just restored', async () => {
	const env = setup();
	const lists = [env.documentShares.list('test'), env.newsletterForms.list()];
	env.as('besi@stille.ch', 'Stille Physio');
	await Promise.all(lists.map((list) => expect(list).rejects.toMatchObject({ code: 'unauthorized' })));
});

afterEach(() => {
	vi.unstubAllGlobals();
});

it('keeps link calls separate from the session even while a signed-in browser is changing accounts', async () => {
	const sent: RequestInit[] = [];
	vi.stubGlobal('fetch', async (_url: string, options: RequestInit) => {
		sent.push(options);
		return Response.json({ name: 'document' });
	});
	const api = new ApiClient(
		'https://example.org',
		() => 'de-CH',
		(key) => key,
	);
	api.adopt({ accessToken: 'access', expiresAt: new Date(Date.now() + 120000).toISOString() });
	const shares = { ...remoteDocumentSharing(api), ...remoteSharedFiles(api.recipient) };
	const invoices = remoteInvoiceLinks(api.recipient);
	const forms = { ...remoteNewsletterForms(api), ...remoteNewsletterSignup(api.recipient) };
	const consents = { ...remoteNewsletterConsents(api), ...remoteNewsletterUnsubscribe(api.recipient) };
	const results = Promise.all([
		shares.details('x'),
		shares.open('x'),
		invoices.linkDetails('x'),
		invoices.open('x', '8000'),
		forms.form('x'),
		forms.confirm('x'),
		consents.unsubscribeView('x'),
		consents.unsubscribe('x'),
		consents.reason('x', ''),
	]);
	api.forget();
	await results;
	expect(sent).toHaveLength(9);
	for (const request of sent) {
		expect(new Headers(request.headers).has('Authorization')).toBe(false);
		expect(request.credentials).toBe('omit');
	}
	api.adopt({ accessToken: 'replacement', expiresAt: new Date(Date.now() + 120000).toISOString() });
	await shares.list('x');
	expect(new Headers(sent.at(-1)?.headers).get('Authorization')).toEqual('Bearer replacement');
	expect(sent.at(-1)?.credentials).toBe('include');
});

it('rejects a file link with a damaged expiration without counting a download', async () => {
	const { db, documentShares } = setup();
	const doc = db.table('documents')[0];
	const share = {
		id: newId(),
		tenantId: doc.tenantId,
		documentId: doc.id,
		token: 'file-link',
		revokedAt: null,
		createdAt: new Date().toISOString(),
		openCount: 0,
		expiresAt: 'invalid',
	};
	db.table('documentShares').push(share);
	await expect(documentShares.open(share.token)).rejects.toMatchObject({ code: 'not_found' });
	expect(db.table('documentShares').find((row) => row.id === share.id)?.openCount).toBe(0);
});
it('never applies the labels of a different tenant to a pending opt-in', async () => {
	const { as, db, context, newsletterForms: forms } = setup();
	as('besi@stille.ch', 'Stille Physio');
	const { token, id } = await forms.save(null, {
		title: 'News',
		intro: '',
		consentText: 'I want this newsletter',
		active: true,
		labels: [],
	});
	const confirmation = await forms.signUp(token, {
		firstName: 'E.',
		lastName: 'Test',
		email: 'opt-in@example.org',
		consent: true,
		website: '',
	});
	const form = db.table('newsletterForms').find((row) => row.id === id)!;
	form.tenantId = db.table('tenants').find((row) => row.id !== context.tenantId())!.id;
	await expect(forms.confirm(confirmation!)).rejects.toMatchObject({ code: 'not_found' });
	expect(db.table('newsletterRequests').some((row) => row.token === confirmation)).toBe(true);
});
it('cannot update another tenant’s campaign through a recipient token', async () => {
	const { db, newsletterConsents } = setup();
	const campaign = db.table('campaigns')[0];
	const party = db.table('parties').find((row) => row.tenantId !== campaign.tenantId)!;
	const before = structuredClone(campaign.stats);
	const link = demoUnsubscribeToken(party.id, campaign.id, 'cross@example.org');
	await expect(newsletterConsents.unsubscribe(link)).rejects.toMatchObject({ code: 'not_found' });
	expect(db.table('campaigns')[0].stats).toEqual(before);
});
