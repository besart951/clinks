import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { invitationMail } from '../../src/services/tenancy/invitation-mail.ts';

const baseLink = 'https://app.clinks.ch/invitation/tok_test_123';

describe('invitationMail', () => {
	it('renders a localized de-CH email with tenant summary, steps, fallback link, security note, and address', () => {
		const mail = invitationMail({
			tenant: 'Homecare24',
			role: 'Administrator',
			link: baseLink,
			locale: 'de-CH',
			logo: null,
			brandColor: '#0f766e',
			firstName: 'Aulona',
			address: { street: 'Martinsbruggstrasse', houseNumber: '85', zip: '9016', city: 'St. Gallen' },
		});

		assert.equal(mail.subject, 'Einladung zu Homecare24 auf CLinks');
		assert.ok(mail.html);
		assert.match(mail.html, /lang="de-CH"/);
		assert.match(mail.html, /Persönliche Einladung/);
		assert.match(mail.html, /Willkommen bei Homecare24/);
		assert.match(mail.html, /Guten Tag Aulona,/);
		assert.match(mail.html, /Administrator/);
		assert.match(mail.html, /72 Stunden/);
		assert.match(mail.html, /Martinsbruggstrasse 85 · 9016 St\. Gallen/);
		assert.match(mail.html, /background:#0f766e/);
		assert.match(mail.html, /color:#ffffff/);
		assert.match(mail.html, /href="https:\/\/app\.clinks\.ch\/invitation\/tok_test_123"/);
		assert.match(mail.html, /Bitte geben Sie diesen Link nicht weiter/);
		assert.doesNotMatch(mail.html, /ß/);
		assert.equal(mail.attachments?.length ?? 0, 0);

		assert.match(mail.text, /Guten Tag Aulona,/);
		assert.match(mail.text, /Organisation: Homecare24/);
		assert.match(mail.text, /Rolle: Administrator/);
		assert.match(mail.text, /Gültigkeit: 72 Stunden/);
		assert.match(mail.text, /1\. Persönlichen Einladungslink öffnen/);
		assert.match(mail.text, /Martinsbruggstrasse 85/);
		assert.match(mail.text, /https:\/\/app\.clinks\.ch\/invitation\/tok_test_123/);
	});

	it('renders en-US with generic greeting and custom description', () => {
		const mail = invitationMail({
			tenant: 'Care Team',
			role: 'Owner',
			link: baseLink,
			locale: 'en-US',
			logo: null,
			description: 'Your workspace is ready to review.',
		});

		assert.equal(mail.subject, 'Invitation to Care Team on CLinks');
		assert.ok(mail.html);
		assert.match(mail.html, /lang="en-US"/);
		assert.match(mail.html, /Hello,/);
		assert.match(mail.html, /Your workspace is ready to review\./);
		assert.match(mail.html, /Please do not forward this link\./);
		assert.match(mail.text, /Hello,/);
		assert.match(mail.text, /Your workspace is ready to review\./);
	});

	it('switches CTA text contrast for light brand colours and falls back on invalid colours', () => {
		const light = invitationMail({
			tenant: 'Sun Care',
			role: 'Admin',
			link: baseLink,
			locale: 'de-CH',
			logo: null,
			brandColor: '#facc15',
		});
		assert.ok(light.html);
		assert.match(light.html, /background:#facc15/);
		assert.match(light.html, /color:#1f2328/);

		const invalid = invitationMail({
			tenant: 'Sun Care',
			role: 'Admin',
			link: baseLink,
			locale: 'de-CH',
			logo: null,
			brandColor: 'javascript:alert(1)',
		});
		assert.ok(invalid.html);
		assert.match(invalid.html, /border-top:4px solid #0f766e/);
		assert.doesNotMatch(invalid.html, /javascript:/);
	});

	it('escapes HTML in user-supplied fields and embeds PNG logo as CID attachment', () => {
		const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
		const mail = invitationMail({
			tenant: 'Praxis <Script>',
			role: 'Admin "X"',
			link: `${baseLink}?a=1&b=2`,
			locale: 'de-CH',
			logo: `data:image/png;base64,${pngBase64}`,
			firstName: '<img src=x>',
			description: 'Test <b>bold</b>',
		});

		assert.ok(mail.html);
		assert.doesNotMatch(mail.html, /<Script>/);
		assert.doesNotMatch(mail.html, /<img src=x>/);
		assert.doesNotMatch(mail.html, /<b>bold<\/b>/);
		assert.match(mail.html, /Praxis &lt;Script&gt;/);
		assert.match(mail.html, /&lt;img src=x&gt;/);
		assert.match(mail.html, /src="cid:tenant-logo@clinks"/);
		assert.equal(mail.attachments?.length, 1);
		assert.equal(mail.attachments?.[0].cid, 'tenant-logo@clinks');
		assert.equal(mail.attachments?.[0].contentType, 'image/png');
	});
});
