import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { expect, test, type Page } from '@playwright/test';
import { addDays } from '@clinks/domain/dates';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import { newId } from '@clinks/domain/ids';

type Api = <T>(method: string, path: string, options?: { token?: string; body?: unknown }) => Promise<T>;
interface Setup {
	api: Api;
	owner: () => Promise<string>;
	partyOps: (id: string, input: { firstName: string; lastName: string }) => unknown[];
	mailFor: (email: string, subject: RegExp) => Promise<string>;
	password: string;
	submitLogin: (page: Page, email: string) => Promise<void>;
}

const board = '/#/calendar?view=board&types=tasks';
const services = '/#/spitex/services';
const synced = { timeout: 30_000 };
const permissions = ['planner.read', 'planner.write', 'contacts.read', 'calendar.read', 'spitex.read'];

type Invitee = { member?: string; page?: Page; writeNotes?: boolean };

/** The acceptance response already signs this device in. Avoid a redundant password login. */
export async function acceptInvitation(page: Page, invitation: string, password: string) {
	await page.goto('/#/invitation/' + invitation);
	await page.getByLabel('Vorname').fill('Elena');
	await page.getByLabel('Nachname').fill('Team');
	await page.getByLabel('Passwort', { exact: true }).fill(password);
	await page.getByRole('button', { name: 'Einladung annehmen' }).click();
	await expect(page).toHaveURL(/#\/dashboard/, synced);
}

async function joinTeam(setup: Setup, invitation: string, { member, page }: Invitee) {
	if (page) {
		await acceptInvitation(page, invitation, setup.password);
		return;
	}
	const accepted = await setup.api<{ session?: { accessToken: string } }>('POST', `/invitations/${invitation}/accept`, {
		token: member,
		body: { firstName: 'Elena', lastName: 'Team', ...(!member ? { password: setup.password } : {}) },
	});
	return accepted.session?.accessToken;
}

async function spitexTenant({ api, owner }: Setup, name: string) {
	const admin = await owner();
	const { tenantId } = await api<{ tenantId: string }>('POST', '/tenants', {
		token: admin,
		body: { name, industry: 'spitex', modules: ['spitex', 'planner'] },
	});
	const { accessToken: token } = await api<{ accessToken: string }>('POST', '/me/tenant', {
		token: admin,
		body: { tenantId },
	});
	const { user } = await api<{ user: { id: string; email: string } }>('GET', '/me', { token });
	return { tenantId, token, user };
}

async function prepare(setup: Setup, email: string, name: string, client: string, invitee: Invitee = {}) {
	const { api, partyOps, mailFor } = setup;
	const { tenantId, token, user } = await spitexTenant(setup, name);
	const role = await api<{ id: string }>('POST', '/tenant/roles', {
		token,
		body: {
			id: null,
			name: 'Einsatzbüro',
			permissions: invitee.writeNotes ? [...permissions, 'spitex.write'] : permissions,
		},
	});
	async function invite(address: string, roleId: string, person: Invitee) {
		await api('POST', '/tenant/invitations', { token, body: { email: address, roleId } });
		const invitation = /invitation\/([A-Za-z0-9_%-]+)/.exec(await mailFor(address, new RegExp(name)))?.[1];
		if (!invitation) throw new Error('Invitation missing');
		return joinTeam(setup, invitation, person);
	}
	const member = await invite(email, role.id, invitee);
	const party = newId<string>();
	const visit = newId<string>();
	// Match the month displayed by the Swiss workspace around UTC month boundaries.
	const month = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' }).slice(0, 7);
	const start = new Date(month + '-12T09:00:00.000Z');
	const write = (ops: unknown[]) => api('POST', '/sync/write', { token, body: { ops } });
	await write([
		...partyOps(party, { firstName: 'Rosa', lastName: client }),
		{ op: 'PUT', table: 'party_roles', id: newId(), data: { party_id: party, role: 'client' } },
		{
			op: 'PUT',
			table: 'appointments',
			id: visit,
			data: {
				title: 'Einsatz',
				kind: 'spitex',
				status: 'planned',
				party_id: party,
				assignee_id: user.id,
				starts_at: start.toISOString(),
				ends_at: new Date(start.getTime() + 3600000).toISOString(),
				location: '',
				notes: '',
				service: 'basic_care',
			},
		},
		{
			op: 'PUT',
			table: 'tasks',
			id: newId(),
			data: {
				title: 'Anruf ' + client,
				description: '',
				status: 'todo',
				priority: 'medium',
				assignee_ids: [],
				due_date: null,
				labels: [],
				sort_order: 1,
				party_id: null,
				checklist: [],
			},
		},
	]);
	await write([
		{
			op: 'PUT',
			table: 'visit_services',
			id: newId(),
			data: {
				appointment_id: visit,
				party_id: party,
				user_id: user.id,
				category: 'b',
				activity: 'Medikamente',
				minutes: 20,
				outside_order: true,
			},
		},
	]);
	return {
		party,
		write,
		tenantId,
		member,
		async inviteReader(page: Page) {
			const reader = await api<{ id: string }>('POST', '/tenant/roles', {
				token,
				body: { id: null, name: 'Dokumentation lesen', permissions: ['spitex.read', 'contacts.read', 'calendar.read'] },
			});
			await invite(`read-${newId()}@example.ch`, reader.id, { page });
		},
		changeRole: (granted: boolean) =>
			api('POST', '/tenant/roles', {
				token,
				body: {
					id: role.id,
					name: 'Einsatzbüro',
					permissions: granted ? permissions : permissions.filter((p) => p !== 'spitex.read'),
				},
			}),
	};
}

// Ask for a forbidden stream explicitly, independent of the UI and its subscription filter.
async function requestedRows(token: string) {
	const endpoint = process.env.VITE_POWERSYNC_URL ?? 'http://localhost:8080';
	const response = await fetch(endpoint + '/sync/stream', {
		method: 'POST',
		redirect: 'error',
		signal: AbortSignal.timeout(15000),
		headers: { authorization: 'Token ' + token, accept: 'application/x-ndjson', 'content-type': 'application/json' },
		body: JSON.stringify({
			buckets: [],
			include_checksum: true,
			raw_data: true,
			client_id: newId(),
			parameters: {},
			streams: {
				include_defaults: false,
				subscriptions: ['tasks', 'visit_services'].map((stream) => ({
					stream,
					parameters: null,
					override_priority: null,
				})),
			},
		}),
	});
	if (!response.ok || !response.body) throw Error('PowerSync HTTP ' + response.status);
	const input = Readable.from(response.body);
	const lines = createInterface({ input });
	const tables = new Set<string>();
	try {
		for await (const line of lines) {
			if (!line.trim()) continue;
			const message = JSON.parse(line);
			if (message.error) throw Error('PowerSync ' + message.error.code);
			for (const row of message.data?.data ?? []) if (row.op === 'PUT') tables.add(row.object_type);
			if (message.checkpoint_complete) return tables;
		}
		throw Error('Missing PowerSync checkpoint');
	} finally {
		lines.close();
		input.destroy();
	}
}

export async function openSidebar(page: Page) {
	const toggle = page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' });
	if (
		(await toggle.isVisible()) &&
		!(await page.getByRole('button', { name: 'Arbeitsbereich', exact: true }).isVisible())
	)
		await toggle.click();
}

async function switchTo(page: Page, name: string, blocked = false) {
	await openSidebar(page);
	await page.getByRole('button', { name: 'Arbeitsbereich', exact: true }).click();
	await page.getByRole('menuitem', { name, exact: true }).click();
	if (blocked) {
		await expect(page.getByText(/Warte auf die Synchronisierung/)).toBeVisible();
	} else {
		await expect(page.getByText('Du arbeitest jetzt in ' + name + '.', { exact: true })).toBeVisible({
			timeout: 15000,
		});
		await expect(page).toHaveURL(/#\/dashboard/);
	}
	await page.keyboard.press('Escape');
	// The offline write can finish while the closing drawer still exposes the old workspace button.
	await expect(page.getByRole('dialog', { name: 'Hauptnavigation' })).toBeHidden();
}

async function signInWithDelay(page: Page, setup: Setup, email: string) {
	const release = Promise.withResolvers<void>();
	await page.route(
		'**/me/tenant',
		async (route) => {
			await release.promise;
			await route.continue();
		},
		{ times: 1 },
	);
	const message = page.getByRole('status').filter({ hasText: 'Die Anmeldung dauert länger' });
	// Only start waiting for the dashboard once the intentionally held request can complete.
	try {
		const selecting = page.waitForRequest(
			(request) => request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/me/tenant'),
		);
		await Promise.all([selecting, setup.submitLogin(page, email)]);
		await expect(message).toBeVisible();
		await expect(page.getByText('Kein Zugriff', { exact: true })).toHaveCount(0);
	} finally {
		release.resolve();
	}
	await expect(page).toHaveURL(/#\/dashboard/, synced);
	await expect(message).toHaveCount(0);
}

async function openPlanningOffice(page: Page, setup: Setup, name: string) {
	const { token, user } = await spitexTenant(setup, name);

	await setup.submitLogin(page, user.email);
	await expect(page).toHaveURL(/#\/dashboard/, synced);
	await openSidebar(page);
	const selector = page.getByRole('button', { name: 'Arbeitsbereich', exact: true });
	if (!(await selector.innerText()).includes(name)) await switchTo(page, name);

	return { token, user };
}

export function remoteSyncTests(setup: Setup) {
	test(
		'refreshes a conflicted Spitex work week without losing it on a failed reload',
		{ tag: ['@spitex', '@time', '@calendar', '@sync'] },
		async ({ page }) => {
			test.setTimeout(120000);
			// Compare the app with a concurrent API save in an isolated practice. No new invitation is needed.
			const name = 'Spitex Linde';
			const { token, user } = await openPlanningOffice(page, setup, name);
			const userId = user.id;
			const weekStart = '2026-11-23';
			const save = (revision: number, startMinute: number) =>
				setup.api('PUT', '/spitex/capacity', {
					token,
					body: { weekStart, userId, revision, windows: [{ weekday: 1, startMinute, endMinute: 1020 }] },
				});
			await save(0, 480);
			await page.setViewportSize({ width: 390, height: 844 });
			await page.goto('/#/spitex?date=' + weekStart);
			await page.getByRole('button', { name: 'Weitere Optionen' }).filter({ visible: true }).click();
			await page.getByRole('menuitem', { name: 'Wochenauslastung' }).click();
			const panel = page.getByRole('dialog', { name: /Auslastung der Woche/ });
			await panel.getByRole('button', { name: 'Kapazität' }).click();
			const card = panel.getByRole('button', { name: /^Praxis Einrichtung/ });
			await expect(card).toContainText('08:00–17:00', synced);
			await card.click();
			await panel.getByRole('button', { name: /Arbeitsfenster für Praxis Einrichtung/ }).click();
			const form = page.getByRole('dialog', { name: 'Arbeitsfenster', exact: true });
			const from = form.getByLabel(/Montag.*Beginn 1/);
			await expect(from).toHaveValue('08:00');
			const submit = form.getByRole('button', { name: 'Speichern', exact: true });
			await expect(submit).toBeDisabled();
			await from.fill('09:30');
			// A second planner has already saved a different start.
			await save(1, 435);
			await submit.click();
			await expect(form.getByRole('alert')).toContainText('Diese Woche wurde inzwischen geändert');
			await expect(submit).toBeDisabled();
			const retry = form.getByRole('button', { name: 'Aktuelle Zeiten laden' });
			await page.route('**/spitex/capacity?*', (r) => r.fulfill({ status: 503 }), { times: 1 });
			await retry.click();
			await expect(form.getByRole('alert')).toBeFocused();
			await expect(from).toHaveValue('09:30');
			await expect(submit).toBeDisabled();
			await retry.click();
			await expect(form.getByRole('status')).toContainText('Aktuelle Zeiten geladen');
			await expect(from).toHaveValue('07:15');
			await expect(from).toBeEnabled();
			await expect(submit).toBeDisabled();
			await from.fill('07:45');
			await submit.click();
			await expect(form).toHaveCount(0);
			await expect(card).toContainText('07:45–17:00');
		},
	);
	test(
		'checks for a concurrent booking and drops the choice when the planner goes offline',
		{ tag: ['@spitex', '@calendar', '@sync'] },
		async ({ page, context }) => {
			test.setTimeout(120000);
			const { token, user } = await openPlanningOffice(page, setup, 'Spitex Weide');
			const weekStart = '2026-11-23';
			const [visit, conflict] = [newId<string>(), newId<string>()];
			const path = '/spitex/tour/assign';
			const write = (ops: unknown[]) => setup.api('POST', '/sync/write', { token, body: { ops } });
			const data = {
				title: 'Hausbesuch',
				kind: 'spitex',
				status: 'planned',
				party_id: null,
				assignee_id: null,
				starts_at: weekStart + 'T09:00:00.000Z',
				ends_at: weekStart + 'T10:00:00.000Z',
				location: '',
				notes: '',
				service: 'basic_care',
			};
			await setup.api('PUT', '/spitex/capacity', {
				token,
				body: {
					weekStart,
					userId: user.id,
					revision: 0,
					windows: [{ weekday: 1, startMinute: 480, endMinute: 1020 }],
				},
			});
			await write([{ op: 'PUT', table: 'appointments', id: visit, data }]);
			const replies: number[] = [];
			page.on('response', (r) => {
				if (r.url().endsWith(path) && r.request().method() === 'POST') replies.push(r.status());
			});
			await page.goto('/#/spitex?date=' + weekStart);
			const open = page.getByRole('button', { name: /zuweisen an$/ });
			const panel = page.locator('[data-visit-panel]');
			const assign = panel.getByRole('button', { name: 'Zuweisen an Praxis Einrichtung' });
			await expect(open).toBeVisible(synced);
			await open.click();
			await expect(panel.getByRole('region', { name: 'Empfohlen' })).toContainText('Praxis Einrichtung', synced);
			// Someone else books the same person while the panel is open: the server refuses, the list follows.
			const parallel = { ...data, assignee_id: user.id, title: 'Parallel geplant' };
			let booked = false;
			await page.route('**' + path, async (route) => {
				if (!booked) await write([{ op: 'PUT', table: 'appointments', id: conflict, data: parallel }]);
				booked = true;
				await route.continue();
			});
			await assign.click();
			await expect(panel.getByRole('alert')).toBeVisible(synced);
			await expect(assign).toHaveCount(0, synced);
			await write([{ op: 'PATCH', table: 'appointments', id: conflict, data: { status: 'cancelled' } }]);
			await expect(assign).toBeVisible(synced);
			await context.setOffline(true);
			await assign.click();
			await expect(panel.getByRole('alert').first()).toContainText('Keine Verbindung');
			await context.setOffline(false);
			const retry = panel.getByRole('button', { name: 'Erneut laden' });
			await expect(async () => {
				if (await retry.isVisible()) await retry.click();
				await expect(assign).toBeVisible({ timeout: 2000 });
			}).toPass(synced);
			await assign.click();
			await expect(panel).toBeHidden(synced);
			await expect(open).toHaveCount(0, synced);
			expect(replies).toEqual([409, 200]);
		},
	);
	test(
		'syncs one confirmed offline care note to another device',
		{ tag: ['@sync', '@spitex'] },
		async ({ page, context, browser, baseURL }) => {
			test.setTimeout(120000);
			const email = `note-${newId()}@example.ch`;
			const { party, inviteReader } = await prepare(setup, email, 'Spitex Waldrand', 'Sommer', {
				page,
				writeNotes: true,
			});
			const route = '/#/spitex/clients/' + party;
			await page.goto(route);
			const section = '[data-section="client.notes"]';
			const notes = page.locator(section);
			const start = notes.getByRole('button', { name: 'Neuer Eintrag' });
			await expect(start).toBeVisible(synced);
			await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
			const other = await browser.newContext({ baseURL });
			try {
				const second = await other.newPage();
				await inviteReader(second);
				await second.goto(route);
				const received = second.locator(section);
				await expect(received).toContainText('Noch keine Einträge.', synced);
				await context.setOffline(true);
				await start.click();
				await notes.getByRole('button', { name: 'Textbaustein für Massnahmen' }).click();
				await page.getByRole('menuitem', { name: 'Massnahme' }).click();
				const field = notes.getByRole('textbox', { name: 'Massnahmen' });
				await expect(field).toBeFocused();
				await page.keyboard.insertText('Übergabe vorbereitet');
				const text = 'Massnahme – Übergabe vorbereitet';
				await expect(field).toHaveValue(text);
				await notes.getByRole('button', { name: 'Speichern', exact: true }).click();
				await expect(notes.getByText(text, { exact: true }).first()).toBeVisible(synced);
				await page.reload();
				await expect(notes.getByText(text, { exact: true }).first()).toBeVisible(synced);
				await expect(received).toContainText('Noch keine Einträge.');
				await context.setOffline(false);
				await expect(received.getByText(text, { exact: true }).first()).toBeVisible(synced);
				await expect(received.getByRole('article')).toHaveCount(1);
				await expect(received.getByRole('button', { name: /Neuer Eintrag|Textbaustein/ })).toHaveCount(0);
				await expect(received.getByRole('textbox')).toHaveCount(0);
			} finally {
				await context.setOffline(false);
				await other.close();
			}
		},
	);

	test(
		'updates the open read-only order after an offline gap',
		{ tag: ['@sync', '@spitex'] },
		async ({ page, context }) => {
			test.setTimeout(120000);
			const email = `order-${newId()}@example.ch`;
			// Keep a single Zurich calendar day even when CI runs across local midnight.
			const now = new Date();
			const today = calendarDateIn(now.toISOString(), 'Europe/Zurich');
			await page.clock.setFixedTime(now);
			const { party, write } = await prepare(setup, email, 'Spitex Seeblick', 'Bach', { page });
			await page.goto('/#/spitex/clients/' + party);
			const card = page.locator('[data-section="client.order"]');
			await expect(card).toContainText('Keine Verordnung erfasst.', synced);
			const id = newId();
			await write([
				{
					op: 'PUT',
					table: 'care_orders',
					id,
					data: {
						party_id: party,
						doctor: 'Dr. Beispiel',
						referrer_party_id: null,
						diagnoses: '',
						assessed_on: null,
						valid_from: addDays(today, -2),
						valid_until: today,
						items: [{ id: newId(), category: 'b', activity: 'Medikamente', minutesPerMonth: 120 }],
					},
				},
			]);
			await expect(card).toContainText('Heute letzter gültiger Tag', synced);
			await context.setOffline(true);
			try {
				await write([{ op: 'PATCH', table: 'care_orders', id, data: { valid_until: addDays(today, 1) } }]);
				await expect(card).toContainText('Heute letzter gültiger Tag');
			} finally {
				await context.setOffline(false);
			}
			await expect(card).toContainText('Noch 1 Tag', synced);
			await expect(card).toContainText(addDays(today, 1).split('-').reverse().join('.'));
			await expect(card.getByRole('button', { name: /Verordnung (bearbeiten|erfassen)/ })).toHaveCount(0);
		},
	);

	for (const width of [1440, 390]) {
		test.describe('workspace transitions ' + width, () => {
			test.use({
				viewport: { width, height: width === 390 ? 844 : 900 },
				hasTouch: width === 390,
				isMobile: width === 390,
			});
			test(
				'retains an offline task across reload and isolates Spitex services on switch and revocation',
				{ tag: ['@sync', '@spitex', '@planner', '@auth'] },
				async ({ page, context }) => {
					test.setTimeout(180000);
					const email = `switch-${newId()}@example.ch`;
					const a = await prepare(setup, email, 'Spitex Aare', 'Morgen');
					const b = await prepare(setup, email, 'Spitex Reuss', 'Abend', { member: a.member });
					const { accessToken } = await setup.api<{ accessToken: string }>('POST', '/me/tenant', {
						token: a.member,
						body: { tenantId: a.tenantId },
					});
					await signInWithDelay(page, setup, email);
					const first = page.getByRole('link', { name: 'Rosa Morgen', exact: true });
					const second = page.getByRole('link', { name: 'Rosa Abend', exact: true });
					const denied = page.getByText('Kein Zugriff', { exact: true });
					const empty = page.getByText('Keine Leistungen in diesem Monat');
					await page.goto(services);
					await expect(first).toBeVisible(synced);
					expect(await requestedRows(accessToken)).toEqual(new Set(['tasks', 'visit_services']));
					await expect(empty).toHaveCount(0);
					await expect(second).toHaveCount(0);
					await page.getByRole('button', { name: 'Vorheriger Monat', exact: true }).click();
					await expect(empty).toBeVisible(synced);
					await page.getByRole('button', { name: 'Nächster Monat', exact: true }).click();
					await expect(first).toBeVisible();
					await switchTo(page, 'Spitex Reuss');
					await page.goto(services);
					await expect(second).toBeVisible(synced);
					await expect(first).toHaveCount(0);
					const selectingA = page.waitForResponse(
						(response) => response.request().method() === 'POST' && response.url().endsWith('/me/tenant'),
					);
					await switchTo(page, 'Spitex Aare');
					const device = await (await selectingA).json();
					await page.goto(services);
					await expect(first).toBeVisible(synced);
					await expect(second).toHaveCount(0);
					await expect(denied).toHaveCount(0);

					await page.goto(board);
					await page.getByRole('button', { name: /Anruf Morgen/ }).click();
					const dialog = page.getByRole('dialog', { name: 'Details' });
					const changed = 'Rückruf am Dienstag';
					await expect(dialog.getByLabel('Titel', { exact: true })).toHaveValue('Anruf Morgen');
					await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
					await context.setOffline(true);
					await dialog.getByLabel('Titel', { exact: true }).fill(changed);
					await dialog.getByRole('button', { name: 'Speichern' }).click();
					await expect(page.getByText(/Auf diesem Gerät gespeichert/)).toBeVisible();
					await page.keyboard.press('Escape');
					await page.reload();
					const card = page.getByRole('button', { name: changed });
					await expect(card).toBeVisible(synced);
					await switchTo(page, 'Spitex Reuss', true);
					await expect(card).toBeVisible();
					// Another tab changed the tenant on the same refresh session. SQLite still belongs to A.
					await setup.api('POST', '/me/tenant', { token: device.accessToken, body: { tenantId: b.tenantId } });
					const writes: string[] = [];
					page.on('response', (response) => {
						if (
							response.ok() &&
							response.url().endsWith('/sync/write') &&
							response.request().postData()?.includes(changed)
						)
							writes.push(response.url());
					});
					await context.setOffline(false);
					await expect.poll(() => writes.length, synced).toBe(1);
					await switchTo(page, 'Spitex Reuss');
					await page.goto(board);
					await expect(page.getByRole('button', { name: /Anruf Abend/ })).toBeVisible(synced);
					await expect(card).toHaveCount(0);
					await switchTo(page, 'Spitex Aare');
					await page.goto(board);
					await expect(card).toBeVisible(synced);
					expect(writes).toHaveLength(1);

					await page.goto(services);
					await expect(first).toBeVisible(synced);
					await context.setOffline(true);
					await a.changeRole(false);
					await expect(first).toBeVisible();
					await context.setOffline(false);
					await expect(first).toHaveCount(0, synced);
					if (process.env.VITE_SYNC_PROFILE !== 'role') await page.reload();
					await expect(denied).toBeVisible(synced);
					await expect(first).toHaveCount(0);
					expect(await requestedRows(accessToken)).toEqual(new Set(['tasks']));
					await a.changeRole(true);
					if (process.env.VITE_SYNC_PROFILE !== 'role') await page.reload();
					await expect(first).toBeVisible(synced);
					await a.changeRole(false);
					await expect(first).toHaveCount(0, synced);
					await openSidebar(page);
					await page.getByRole('button', { name: 'Kontomenü' }).click();
					await page.getByRole('menuitem', { name: 'Abmelden' }).click();
					await expect(page).toHaveURL(/#\/login/, synced);
					await setup.submitLogin(page, email);
					await expect(page).toHaveURL(/#\/dashboard/, synced);
					await page.goto(services);
					await expect(denied).toBeVisible(synced);
					await expect(first).toHaveCount(0);
				},
			);
		});
	}
}
