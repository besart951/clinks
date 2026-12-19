import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { newId } from '@clinks/domain/ids';
import { contractTextDocument } from '@clinks/domain/contracts';
import { renderEditorContractPdf } from '@clinks/contract-pdf';
import { nodeContractAssets } from '@clinks/contract-pdf/node-assets';
import { expect, test, type Page } from '@playwright/test';
import { issued } from '@clinks/contracts/contracts';

type Api = <T>(method: string, path: string, options?: { body?: unknown; token?: string }) => Promise<T>;
type Fixture = {
	api: Api;
	apiUrl: string;
	mailpit: string;
	password: string;
	codeFor(email: string): Promise<string>;
	mailFor(email: string, subject: RegExp): Promise<string>;
	practice(email: string, name: string): Promise<string>;
	signIn(page: Page, email: string): Promise<void>;
	partyOps(id: string, party: { firstName: string; lastName: string; email: string }): unknown[];
};
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
async function setup(f: Fixture, page: Page) {
	const email = 'contracts-' + newId() + '@example.ch',
		recipient = 'recipient-' + newId() + '@example.ch',
		partyId = newId<string>();
	const token = await f.practice(email, 'Praxis für Vertragstests');
	await f.api('POST', '/sync/write', {
		token,
		body: {
			ops: [
				...f.partyOps(partyId, { firstName: 'Nora', lastName: 'Muster', email: recipient }),
				{ op: 'PUT', table: 'party_roles', id: newId(), data: { party_id: partyId, role: 'patient' } },
			],
		},
	});
	await f.signIn(page, email);
	return { email, recipient, partyId, token };
}
/** «Neue Vorlage» and how it starts: empty, or from a Word file or PDF picked in the dialog. */
async function startTemplate(
	page: Page,
	title: string,
	from?: { option: RegExp; file: Parameters<Page['setInputFiles']>[1] },
) {
	await page.goto('/#/contracts?tab=templates&scope=physio');
	await page.getByRole('button', { name: 'Neue Vorlage', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Neue Vorlage' });
	if (from) await dialog.getByRole('button', { name: from.option }).setInputFiles(from.file);
	else await dialog.getByRole('button', { name: /^Leeres Dokument/ }).click();
	await page.getByLabel('Vertragstitel').fill(title);
}
async function saveTemplate(page: Page, title: string) {
	await page.getByRole('button', { name: 'Speichern', exact: true }).click();
	await expect(page.getByRole('status').filter({ hasText: /^Gespeichert$/ })).toBeVisible();
	await page.getByRole('button', { name: 'Vorlagen', exact: true }).click();
	await expect(page.getByRole('row').filter({ hasText: title })).toBeVisible();
}
async function issueFromChart(page: Page, partyId: string, recipient: string, title: string, withPractice: boolean) {
	await page.goto('/#/physio/' + partyId);
	await page.getByRole('button', { name: 'Vertrag erstellen', exact: true }).click();
	const wizard = page.getByRole('dialog', { name: 'Vertrag erstellen' });
	await expect(wizard.getByRole('radio', { name: 'Behandlungsvertrag', exact: true })).toBeVisible();
	await wizard.getByText(title, { exact: true }).click();
	await wizard.getByRole('button', { name: 'Weiter', exact: true }).click();
	await wizard
		.getByRole('group', { name: 'Empfänger:in', exact: true })
		.getByLabel('E-Mail', { exact: true })
		.fill(recipient);
	if (withPractice) {
		await wizard.getByLabel('Als Praxis jetzt unterschreiben').check();
		await wizard.getByLabel('Ort', { exact: true }).fill('Bern');
		await wizard.getByRole('button', { name: 'Unterschrift', exact: true }).click();
		const signing = page.locator('dialog[open]').last();
		await signing.getByRole('button', { name: 'Tippen' }).click();
		await signing.getByLabel('Name', { exact: true }).fill('Fritz Finanz');
		await signing.getByRole('button', { name: 'Unterschrift übernehmen' }).click();
	}
	await wizard.getByRole('button', { name: 'Weiter', exact: true }).click();
	await wizard.getByLabel('Signaturlink kopieren').check();
	const response = page.waitForResponse(
		(r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/contracts',
	);
	await wizard.getByRole('button', { name: 'Zur Unterschrift freigeben' }).click();
	const posted = await response;
	expect(posted.status(), await posted.text()).toBe(201);
	const result = issued.parse(await posted.json());
	await expect(page.getByLabel(/Unterschriftslink ·/)).toHaveValue(result.links[0].url);
	return { id: result.id, link: result.links[0].url };
}
async function draw(page: Page) {
	const dialog = page.locator('dialog[open]').last(),
		canvas = dialog.locator('canvas');
	await expect(canvas).toBeVisible();
	const box = await canvas.boundingBox();
	if (!box) throw Error('No signature pad');
	await page.mouse.move(box.x + box.width * 0.13, box.y + box.height * 0.6);
	await page.mouse.down();
	for (const [x, y] of [
		[0.2, 0.22],
		[0.32, 0.8],
		[0.49, 0.35],
		[0.55, 0.62],
		[0.82, 0.4],
	])
		await page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 5 });
	await page.mouse.up();
	await dialog.getByRole('button', { name: 'Unterschrift übernehmen' }).click();
}
async function completeGuest(page: Page) {
	await page.getByLabel('Ort der Unterschrift').fill('Winterthur');
	await page.getByRole('checkbox', { name: /Ich habe den Vertrag gelesen/ }).check();
	await page.getByRole('button', { name: 'Verbindlich unterschreiben', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Vertrag abgeschlossen' })).toBeVisible();
}
async function verifyEvidence(
	f: Fixture,
	office: Page,
	guest: Page,
	data: { id: string; link: string },
	token: string,
	recipient: string,
	partyId: string,
	title: string,
	expectedContent: readonly string[],
) {
	const auth = await office.request.get(f.apiUrl + '/contracts/' + data.id + '/pdf', {
		headers: { Authorization: 'Bearer ' + token },
	});
	expect(auth.status()).toBe(200);
	const bytes = await auth.body(),
		checksum = sha(bytes);
	const download = guest.waitForEvent('download');
	await guest.getByRole('button', { name: 'Unterschriebenes PDF herunterladen' }).click();
	const file = await (await download).path();
	if (!file) throw Error('Missing signed PDF download');
	expect(sha(await readFile(file))).toBe(checksum);
	await expect
		.poll(
			async () => {
				const search = await guest.request.get(f.mailpit + '/api/v1/search', {
					params: { query: 'to:' + recipient + ' has:attachment' },
				});
				const { messages } = (await search.json()) as { messages: { ID: string }[] };
				for (const m of messages) {
					const msg = await guest.request.get(f.mailpit + '/api/v1/message/' + m.ID);
					const a = ((await msg.json()) as { Attachments: { FileName: string; PartID: string }[] }).Attachments.find(
						(a) => a.FileName === 'contract-' + data.id + '.pdf',
					);
					if (a)
						return sha(
							await (await guest.request.get(f.mailpit + '/api/v1/message/' + m.ID + '/part/' + a.PartID)).body(),
						);
				}
				return '';
			},
			{ timeout: 30000 },
		)
		.toBe(checksum);
	await office.goto('/#/physio/' + partyId);
	await office.getByRole('button', { name: 'PDF-Vorschau', exact: true }).click();
	const preview = office.getByRole('dialog', { name: title });
	for (const text of expectedContent) await expect(preview.locator('figcaption')).toContainText(text);
	await preview.getByRole('button', { name: 'Nächste Seite' }).click();
	await expect(preview.locator('figcaption')).toContainText('Unterschriftsnachweis');
	await expect(preview.locator('figcaption')).toContainText(data.id);
	await preview.getByRole('button', { name: 'Schliessen' }).click();
	await office.goto('/#/documents');
	await expect(office.getByRole('heading', { level: 1, name: 'Dokumente' })).toBeVisible();
	await expect(office.getByText(title + '.pdf', { exact: true })).toHaveCount(0);
}
export function remoteContractTests(f: Fixture) {
	test(
		'imports Word, adds two roles and signs after an email code on a separate device',
		{ tag: '@contracts' },
		async ({ page: office, browser }) => {
			test.setTimeout(180000);
			const who = await setup(f, office),
				title = 'Behandlungsvereinbarung';
			await startTemplate(office, title, {
				option: /^Aus Word-Dokument/,
				file: new URL('../../../api/test/integration/fixtures/contract-import.docx', import.meta.url).pathname,
			});
			const paper = office.locator('[contenteditable=true][role=textbox]');
			await expect(paper).toContainText('Prüfvertrag');
			await paper.click();
			await office.keyboard.press('Control+End');
			await office.getByRole('button', { name: 'Platzhalter', exact: true }).click();
			await office.getByRole('menuitem', { name: 'Vorname', exact: true }).click();
			await office.getByRole('button', { name: 'Feld', exact: true }).click();
			await office.getByRole('menuitem', { name: 'Checkbox', exact: true }).click();
			await office
				.getByRole('region', { name: 'Ausgewähltes Feld' })
				.getByLabel('Bezeichnung', { exact: true })
				.fill('Behandlung akzeptiert');
			const fields = office.getByRole('region', { name: 'Alle Felder' });
			await expect(fields.getByRole('button', { name: /^Behandlung akzeptiert\s*Empfänger:in$/ })).toHaveCount(1);
			await office.getByRole('tab', { name: 'Unterzeichnende' }).click();
			await office.getByRole('button', { name: 'Unterzeichnende hinzufügen' }).click();
			const role = office.getByRole('tabpanel').getByRole('listitem').last();
			await role.getByLabel('Bezeichnung', { exact: true }).fill('Praxis');
			await role.getByRole('combobox', { name: 'Art der Rolle' }).click();
			await office.getByRole('option', { name: 'Praxis (angemeldete Person)' }).click();
			await office.getByRole('tab', { name: 'Felder' }).click();
			await expect(fields.getByRole('button', { name: /^Unterschrift\s*Praxis$/ })).toHaveCount(1);
			await office.getByRole('tab', { name: 'Layout & Versand' }).click();
			await office.getByRole('switch', { name: 'E-Mail-Code verlangen' }).click();
			await saveTemplate(office, title);
			const data = await issueFromChart(office, who.partyId, who.recipient, title, true);
			const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
			try {
				await guest.goto(data.link);
				await expect(guest.getByText('Prüfvertrag')).toHaveCount(0);
				const code = guest.getByLabel('Sechsstelliger Bestätigungscode');
				const mailed = await f.codeFor(who.recipient);
				await code.fill(mailed === '111111' ? '222222' : '111111');
				await guest.getByRole('button', { name: 'E-Mail bestätigen', exact: true }).click();
				await expect(code).toHaveAccessibleDescription('Der Code stimmt nicht. Prüfe die sechs Ziffern.');
				await expect(guest.getByText('Prüfvertrag')).toHaveCount(0);
				await code.fill(mailed);
				await expect(guest.getByRole('alert')).toHaveCount(0);
				const verification = guest.waitForResponse(
					(r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/otp/verify'),
				);
				await guest.getByRole('button', { name: 'E-Mail bestätigen', exact: true }).click();
				expect((await verification).status()).toBe(200);
				await expect(guest.getByRole('heading', { name: title })).toBeVisible();
				const independent = await browser.newPage();
				try {
					await independent.goto(data.link);
					await expect(independent.getByLabel('Sechsstelliger Bestätigungscode')).toBeVisible();
					await expect(independent.getByText(/Prüfvertrag/)).toHaveCount(0);
				} finally {
					await independent.close();
				}
				await expect(guest.getByText(/Prüfvertrag/).first()).toBeVisible();
				await expect(guest.locator('.sign-paper')).toContainText('Fritz Finanz');
				await guest.getByRole('button', { name: 'Nächstes Pflichtfeld' }).click();
				const acceptance = guest.getByRole('checkbox', { name: 'Behandlung akzeptiert', exact: true });
				await expect(acceptance).toBeFocused();
				await acceptance.check();
				await guest.getByRole('button', { name: 'Unterschrift', exact: true }).click();
				await draw(guest);
				await completeGuest(guest);
				await verifyEvidence(f, office, guest, data, who.token, who.recipient, who.partyId, title, [
					'Prüfvertrag',
					'Nora',
					'Behandlung akzeptiert',
					'Fritz Finanz',
				]);
			} finally {
				await guest.close();
			}
		},
	);
	test(
		'places fields on an uploaded PDF and opens the completed overlay and its certificate',
		{ tag: '@contracts' },
		async ({ page: office, browser }) => {
			test.setTimeout(180000);
			const who = await setup(f, office),
				title = 'Overlay-Behandlung';
			const base = await renderEditorContractPdf(
				{ title, locale: 'de-CH', fields: [], documentJson: contractTextDocument('Vorlage für die Behandlung') },
				await nodeContractAssets(),
			);
			await startTemplate(office, title, {
				option: /^PDF mit Feldern/,
				file: { name: 'behandlung.pdf', mimeType: 'application/pdf', buffer: Buffer.from(base) },
			});
			const placed = office.getByRole('button', { name: 'Unterschrift · Empfänger:in', exact: true });
			await expect(placed).toBeVisible();
			await placed.focus();
			await placed.press('ArrowRight');
			await office.getByRole('tab', { name: 'Felder' }).click();
			await office.getByRole('button', { name: 'Datum', exact: true }).click();
			await saveTemplate(office, title);
			const data = await issueFromChart(office, who.partyId, who.recipient, title, false);
			const guest = await browser.newPage();
			try {
				// An unreadable overlay must never allow a guest to sign unseen pages.
				await guest.route(
					'**/base-pdf',
					(route) => route.fulfill({ contentType: 'application/pdf', body: 'not a PDF' }),
					{ times: 1 },
				);
				await guest.goto(data.link);
				await expect(guest.getByRole('alert')).toBeVisible();
				await expect(guest.getByRole('button', { name: 'Nächstes Pflichtfeld' })).toBeDisabled();
				await expect(guest.getByRole('button', { name: 'Verbindlich unterschreiben' })).toBeDisabled();
				await guest.getByRole('button', { name: 'Erneut versuchen' }).click();
				await guest.getByRole('button', { name: 'Nächstes Pflichtfeld' }).click();
				const outer = guest.locator('dialog[open]').first();
				await outer.getByRole('button', { name: 'Unterschrift', exact: true }).click();
				await draw(guest);
				await outer.getByRole('button', { name: 'Schliessen' }).click();
				await guest.getByRole('button', { name: 'Nächstes Pflichtfeld' }).click();
				await outer.getByLabel('Datum', { exact: true }).fill('2026-12-01');
				await outer.getByRole('button', { name: 'Schliessen' }).click();
				await completeGuest(guest);
				await verifyEvidence(f, office, guest, data, who.token, who.recipient, who.partyId, title, [
					'Vorlage für die Behandlung',
					'2026-12-01',
				]);
			} finally {
				await guest.close();
			}
		},
	);
	test(
		'shows office staff their general contracts and hides both clinical scopes in lists and links',
		{ tag: '@contracts' },
		async ({ page, browser }) => {
			test.setTimeout(120000);
			const owner = 'scope-' + newId() + '@example.ch',
				staff = 'office-' + newId() + '@example.ch';
			const original = await f.practice(owner, 'Praxis');
			const { tenantId } = await f.api<{ tenantId: string }>('POST', '/tenants', {
				token: original,
				body: { name: 'Praxis und Pflege', industry: 'physio', modules: ['physio', 'spitex', 'finance'] },
			});
			const { accessToken: token } = await f.api<{ accessToken: string }>('POST', '/me/tenant', {
				token: original,
				body: { tenantId },
			});
			const partyId = newId<string>();
			await f.api('POST', '/sync/write', {
				token,
				body: { ops: f.partyOps(partyId, { firstName: 'Nora', lastName: 'Test', email: 'example@example.ch' }) },
			});
			const records: Record<string, string> = {};
			for (const scope of ['general', 'physio', 'spitex']) {
				const { id } = await f.api<{ id: string }>('POST', '/contracts/templates', {
					token,
					body: { scope, title: 'Vertrag ' + scope, kind: 'editor' },
				});
				await f.api('POST', '/contracts/templates/' + id + '/versions', {
					token,
					body: {
						documentJson: contractTextDocument('Vereinbarung'),
						signerRoles: [{ key: 'r', label: 'Empfängerin', kind: 'external', order: 1, required: true }],
						fields: [{ id: 's', type: 'signature', roleKey: 'r', label: 'Unterschrift', required: true }],
					},
				});
				const instance = await f.api<{ id: string }>('POST', '/contracts', {
					token,
					body: {
						requestId: newId(),
						templateId: id,
						partyId,
						delivery: 'link',
						signers: [{ roleKey: 'r', signerName: 'Nora Test' }],
					},
				});
				records[scope] = instance.id;
			}
			const { id: roleId } = await f.api<{ id: string }>('POST', '/tenant/roles', {
				token,
				body: { id: null, name: 'Büro', permissions: ['contacts.read', 'documents.read'] },
			});
			await f.api('POST', '/tenant/invitations', { token, body: { email: staff, roleId } });
			const mail = await f.mailFor(staff, /Einladung/);
			const invite = /invitation\/([A-Za-z0-9_%-]+)/.exec(mail);
			expect(invite).toBeTruthy();
			await f.api('POST', '/invitations/' + invite![1] + '/accept', {
				body: { firstName: 'Büro', lastName: 'Test', password: f.password },
			});
			const session = await f.api<{ session: { accessToken: string } }>('POST', '/auth/sign-in', {
				body: { email: staff, password: f.password },
			});
			const headers = { Authorization: 'Bearer ' + session.session.accessToken };
			const summary = await page.request.get(f.apiUrl + '/contracts', { headers });
			expect(summary.status()).toBe(200);
			expect(((await summary.json()) as { scope: string }[]).map((r) => r.scope)).toEqual(['general']);
			for (const scope of ['physio', 'spitex'])
				expect((await page.request.get(f.apiUrl + '/contracts/' + records[scope], { headers })).status()).toBe(404);
			const limited = await browser.newPage();
			try {
				await f.signIn(limited, staff);
				await limited.goto('/#/contracts');
				await expect(limited.getByText('Vertrag general', { exact: true })).toBeVisible();
				for (const scope of ['physio', 'spitex'])
					await expect(limited.getByText('Vertrag ' + scope, { exact: true })).toHaveCount(0);
			} finally {
				await limited.close();
			}
		},
	);
}
