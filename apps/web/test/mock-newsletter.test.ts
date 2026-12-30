import { expect, it } from 'vitest';
import { setup } from './support/demo.ts';

it('never returns a previous opt-in token when the sign-up honeypot is filled', async () => {
	const { as, db, newsletterForms: forms } = setup();
	as('besi@stille.ch', 'Stille Physio');

	const { token } = await forms.save(null, {
		title: 'Updates',
		intro: '',
		consentText: 'I agree to receive news by email.',
		active: true,
		labels: [],
	});
	const input = {
		firstName: 'Mia',
		lastName: 'Muster',
		email: 'news@example.org',
		consent: true,
		website: '',
	} as const;
	const confirmation = await forms.signUp(token, input);
	expect(confirmation).toHaveLength(32);
	const requests = db.table('newsletterRequests').length;
	expect(await forms.signUp(token, { ...input, website: 'example.org' })).toBeNull();
	expect(db.table('newsletterRequests')).toHaveLength(requests);
	expect(await forms.confirm(confirmation!)).toEqual({ tenantName: 'Stille Physio' });
	await expect(forms.confirm(confirmation!)).rejects.toMatchObject({ code: 'not_found' });
});

it('keeps the consent text from sign-up even after the form is edited', async () => {
	const { as, db, newsletterForms: forms } = setup();
	as('besi@stille.ch', 'Stille Physio');
	const input = { title: 'Updates', intro: '', consentText: 'Please send me news.', active: true, labels: [] };
	const { id, token } = await forms.save(null, input);
	const email = 'signup@example.org';
	const confirmation = await forms.signUp(token, {
		firstName: 'Mia',
		lastName: 'Kuhn',
		email,
		consent: true,
		website: '',
	});
	await forms.save(id, { ...input, consentText: 'Please send me special offers.' });
	await forms.confirm(confirmation!);
	expect(db.table('newsletterConsents').find((row) => row.email === email)?.consentText).toBe(input.consentText);
});
