import type { TableName } from '../src/lib/data/snapshot.ts';
import { expect, it, vi } from 'vitest';
import { ContactFormModel } from '../src/lib/features/contacts/contact-form.svelte.ts';
import { workspaceActions } from '../src/lib/state/actions.ts';
import { reportSource } from './support/report.ts';
import type { LabelGroup } from '@clinks/domain/contact-labels';
import type { Party } from '@clinks/domain/party';

function fixture() {
	const { env, source } = reportSource();
	env.as('besi@stille.ch', 'Stille Physio');
	const notify = { success: vi.fn(), error: vi.fn() };
	const session = { ...source.session, scopeVersion: 1 };
	const { api } = env;
	const listeners = new Set<(table: TableName) => void>();
	const changes = {
		on(listener: (table: TableName) => void) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
	const changed = (table: TableName) => listeners.forEach((listener) => listener(table));
	const form = new ContactFormModel({ changes, ...workspaceActions((k) => k, notify), api, session, notify });
	return { form, api, session, notify, changed, listeners };
}

it('ignores an outdated catalog after reopening a different contact', async () => {
	const { form, api } = fixture();
	const late = Promise.withResolvers<LabelGroup[]>();
	vi.spyOn(api.labelGroups, 'list').mockReturnValueOnce(late.promise);
	form.start(null);
	form.start(null);
	await vi.waitFor(() => expect(form.catalog?.groups.length).toBeGreaterThan(0));
	const catalog = form.catalog;
	late.resolve([]);
	await new Promise<void>((resolve) => setImmediate(resolve));
	expect(form.catalog).toBe(catalog);
});

it('never applies an old draft to the next session', async () => {
	const { form, api, session } = fixture();
	const save = vi.spyOn(api, 'saveContact');
	form.start(null, { firstName: 'Lea', lastName: 'Name' });
	session.scopeVersion++;
	expect(await form.save()).toBeNull();
	expect(save).not.toHaveBeenCalled();
});

it('rejects a double submission and ignores a late result when another editor is open', async () => {
	const { form, api } = fixture();
	const reply = Promise.withResolvers<Party>();
	const save = vi.spyOn(api, 'saveContact').mockReturnValueOnce(reply.promise);
	const [party] = await api.parties.list();
	form.start(null, { firstName: 'Mia', lastName: 'Muster' });
	const saving = form.save();
	expect(await form.save()).toBeNull();
	expect(save).toHaveBeenCalledTimes(1);
	form.start(null, { firstName: 'Neu' });
	form.value.lastName = 'Anders';
	reply.resolve(party);
	expect(await saving).toBeNull();
	expect(form.dirty).toBe(true);
});

it('clears a corrected field without marking untouched fields as invalid', async () => {
	const { form } = fixture();
	form.start(null, { email: 'invalid' });
	expect(form.fields).toEqual({});
	expect(await form.save()).toBeNull();
	expect(form.fields.lastName).toBeTruthy();
	expect(form.fields.email).toBeTruthy();
	form.value.lastName = ' ';
	form.clearResolvedErrors();
	expect(form.fields.lastName).toBeTruthy();
	form.value.lastName = 'Müller';
	form.clearResolvedErrors();
	expect(form.fields.lastName).toBeUndefined();
	expect(form.fields.email).toBeTruthy();
	form.value.lastName = '';
	form.clearResolvedErrors();
	expect(form.fields.lastName).toBeUndefined();
	form.value.email = 'anna@example.ch';
	form.clearResolvedErrors();
	expect(form.fields).toEqual({});
});

it('adds the late-synced label options without losing names or the selected patient role', async () => {
	const { form, api, changed } = fixture();
	vi.spyOn(api.labelGroups, 'list').mockResolvedValueOnce([]);
	const labels = vi.spyOn(api.labels, 'list').mockResolvedValueOnce([]);
	form.start(null);
	await vi.waitFor(() => expect(form.catalog?.groups).toEqual([]));
	form.value.firstName = 'Lena';
	form.toggleRole('patient', true);
	changed('labelGroups');
	changed('labels');
	await vi.waitFor(() =>
		expect(
			form.catalog?.groups.find((g) => g.name === 'Zuweisung durch')?.options.some((l) => l.name === 'Spital'),
		).toBe(true),
	);
	expect(form.value.firstName).toBe('Lena');
	expect(form.roles).toContain('patient');
	const reads = labels.mock.calls.length;
	changed('tasks');
	expect(labels).toHaveBeenCalledTimes(reads);
});

it('disconnects the previous form and never shows another session’s catalog', async () => {
	const { form, session, listeners } = fixture();
	form.start(null);
	form.start(null);
	await vi.waitFor(() => expect(form.catalog?.groups.length).toBeGreaterThan(0));
	expect(listeners.size).toBe(1);
	session.scopeVersion++;
	expect(form.catalog).toBeNull();
	form.close();
	expect(listeners.size).toBe(0);
});
