import { describe, expect, it } from 'vitest';
import { newId } from '@clinks/domain/ids';
import { setup } from './support/demo.ts';

const email = 'besi@stille.ch';
const first = 'Stille Physio',
	second = 'Stille Spitex Seeland';
const sender = {
	kind: 'business',
	displayName: 'Test',
	address: 'info@demo.ch',
	isDefault: true,
	userId: null,
	replyTo: null,
	signature: '',
} as const;
const domain = { domain: 'demo.ch', purpose: 'business' } as const;
describe('mail settings in the workspace', () => {
	it('rejects an abandoned domain after key generation even if the new tenant has the same manager', async () => {
		const env = setup();
		env.as(email, first);
		const add = env.mailSettings.addDomain(domain);
		env.as(email, second);
		await expect(add).rejects.toMatchObject({ code: 'unauthorized' });
		expect(env.db.table('mailDomains')).toHaveLength(0);
	});

	it('does not delete another workspace’s sender or domain by id', async () => {
		const env = setup();
		env.as(email, first);
		const record = await env.mailSettings.addDomain(domain);
		const saved = await env.mailSettings.saveSender(null, sender);
		env.as(email, second);
		await expect(env.mailSettings.removeSender(saved.id)).rejects.toMatchObject({ code: 'not_found' });
		await expect(env.mailSettings.removeDomain(record.id)).rejects.toMatchObject({ code: 'not_found' });
		env.as(email, first);
		const current = await env.mailSettings.settings();
		expect(current.domains).toEqual([record]);
		expect(current.senders).toEqual([saved]);
	});

	it('never upserts an unknown sender id or transfers an existing sender across workspaces', async () => {
		const env = setup();
		env.as(email, first);
		await env.mailSettings.addDomain(domain);
		const saved = await env.mailSettings.saveSender(null, sender);
		env.as(email, second);
		await env.mailSettings.addDomain({ ...domain, domain: 'team.ch' });
		const input = { ...sender, address: 'info@team.ch' };
		const other = await env.mailSettings.saveSender(null, input);
		for (const id of [saved.id, newId()]) {
			await expect(env.mailSettings.saveSender(id, { ...input, address: 'new@team.ch' })).rejects.toMatchObject({
				code: 'not_found',
			});
		}
		expect((await env.mailSettings.settings()).senders).toEqual([other]);
		env.as(email, first);
		expect((await env.mailSettings.settings()).senders).toEqual([saved]);
	});

	it('only binds personal senders to active users in their own workspace', async () => {
		const env = setup();
		const person = env.as(email, first);
		await env.mailSettings.addDomain(domain);
		for (const input of [
			{ ...sender, userId: person.id },
			{ ...sender, kind: 'personal' as const },
			{ ...sender, kind: 'personal' as const, userId: newId() },
		]) {
			await expect(env.mailSettings.saveSender(null, input)).rejects.toMatchObject({ code: 'validation' });
		}
		const saved = await env.mailSettings.saveSender(null, { ...sender, kind: 'personal', userId: person.id });
		expect(saved.userId).toBe(person.id);
	});
});
