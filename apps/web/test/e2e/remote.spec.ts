import { acceptInvitation, openSidebar, remoteSyncTests } from './remote-sync.ts';
import { remoteContractTests } from './remote-contracts.ts';
import { remoteBookingTests } from './remote-booking.ts';
import { employmentEntryFlow } from './employment-entries.ts';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { contractTextDocument } from '@clinks/domain/contracts';
import { clearRateLimits } from '@clinks/db/testing';
import { newId } from '@clinks/domain/ids';
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { selectNewsletterAddress, addContactField } from './helpers.ts';
import { failOnCspViolations } from './csp-guard.ts';

// A signed-in secondary device keeps syncing beyond its test unless its context is closed.
const test = base.extend<{ openDevice: (email?: string) => Promise<Page> }>({
	openDevice: async ({ browser }, use) => {
		const devices: BrowserContext[] = [];
		try {
			await use(async (email) => {
				const device = await browser.newContext();
				devices.push(device);
				const page = await device.newPage();
				if (email !== undefined) await signInOnDevice(page, email);
				return page;
			});
		} finally {
			await Promise.all(devices.map((device) => device.close()));
		}
	},
});

failOnCspViolations();
test.beforeEach(clearRateLimits);

const mailpit = process.env.MAILPIT_URL ?? 'http://localhost:8025';
const password = 'correct-horse-battery';

type PartyInput = {
	firstName?: string;
	lastName?: string;
	/** Given for an organisation instead of a first and last name. */
	organization?: string;
	email?: string;
	phone?: string;
	address?: { street: string; houseNumber: string; zip: string; city: string };
	notes?: string;
};

/** The sync operations for a party with its profile and the ways to reach it, as a device uploads them. */
function partyOps(id: string, input: PartyInput) {
	const put = (table: string, data: Record<string, unknown>, rowId = newId<string>()) => ({
		op: 'PUT',
		table,
		id: rowId,
		data,
	});
	const point = (channel: string, value: string) =>
		put('party_contact_points', {
			party_id: id,
			channel,
			context: 'private',
			employment_id: null,
			value,
			label: '',
			is_primary: 1,
		});
	const name = input.organization ?? `${input.firstName ?? ''} ${input.lastName ?? ''}`.trim();
	return [
		put(
			'parties',
			{ kind: input.organization ? 'organization' : 'person', display_name: name, notes: input.notes ?? '' },
			id,
		),
		input.organization
			? put(
					'party_organizations',
					{ party_id: id, name: input.organization, legal_form: '', uid_number: '', vat_number: '', industry: '' },
					id,
				)
			: put(
					'party_people',
					{
						party_id: id,
						first_name: input.firstName ?? '',
						last_name: input.lastName ?? '',
						salutation: '',
						title: '',
						birthday: null,
						gender: '',
					},
					id,
				),
		...(input.email ? [point('email', input.email)] : []),
		...(input.phone ? [point('phone', input.phone)] : []),
		...(input.address
			? [
					put('party_addresses', {
						party_id: id,
						context: 'private',
						employment_id: null,
						street: input.address.street,
						house_number: input.address.houseNumber,
						zip: input.address.zip,
						city: input.address.city,
						country: 'CH',
						extra: '',
						is_primary: 1,
					}),
				]
			: []),
	];
}

/** The six-digit code from the newest mail to `email` in Mailpit. */
async function codeFor(email: string): Promise<string> {
	for (let attempt = 0; attempt < 20; attempt++) {
		const response = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
		const { messages } = (await response.json()) as { messages: { Snippet: string }[] };
		const code = messages[0] && /\b(\d{6})\b/.exec(messages[0].Snippet)?.[1];
		if (code) return code;
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
	throw new Error(`no code mailed to ${email}`);
}

// These redirects include real API round trips. Keep the same budget as sign-out,
// scoped to authentication, without retrying writes or changing the overall test limit.
const expectAuth = expect.configure({ timeout: 15_000 });

/** Each caller starts in a fresh Playwright context. Boot the signed-out app once. */
async function signUpAndOnboard(page: Page, email: string, tenant: string) {
	await page.goto('/');
	await expectAuth(page).toHaveURL(/#\/login/); // the redirect of a signed-out visit has settled
	await page.goto('/#/signup');
	await page.getByLabel('Vorname').fill('Erika');
	await page.getByLabel('Nachname').fill('Ende');
	await page.getByLabel('E-Mail-Adresse').fill(email);
	await page.getByLabel('Passwort', { exact: true }).fill(password);
	await page.getByRole('checkbox').check();
	await page.getByRole('button', { name: 'Konto erstellen' }).click();
	await expectAuth(page).toHaveURL(/#\/verify-email/);
	await page.getByLabel('Code').fill(await codeFor(email));
	await page.getByRole('button', { name: 'Bestätigen' }).click();
	await expectAuth(page).toHaveURL(/#\/onboarding/);
	await page.getByLabel('Mandantenname').fill(tenant);
	for (let step = 0; step < 3; step++) await page.getByRole('button', { name: 'Weiter' }).click();
	await page.getByRole('button', { name: 'Später einladen' }).click();
	await page.getByRole('button', { name: 'Arbeitsbereich erstellen' }).click();
	await expectAuth(page).toHaveURL(/#\/dashboard/);
}

test(
	'synchronises a vacation approval and cancellation across devices',
	{ tag: ['@time', '@sync'] },
	async ({ page, openDevice }) => {
		test.slow();
		const email = 'vacation-' + newId<string>() + '@example.ch';
		await physiotherapyTenant(email, 'Ferienplanung');
		await signInOnDevice(page, email);
		const second = await openDevice(email);
		await second.goto('/#/time?view=vacations');
		await page.goto('/#/time?view=vacations');
		const dialog = page.getByRole('dialog');
		// The practice also has its provisioner as a member, so open the person instead of taking the first one.
		await page.getByRole('row').getByRole('button', { name: 'Fritz Finanz' }).click({ timeout: 30000 });
		await dialog.getByRole('button', { name: 'Ferien eintragen' }).click();
		await dialog.getByLabel('Von', { exact: true }).fill('2027-03-01');
		await dialog.getByLabel('Bis', { exact: true }).fill('2027-03-02');
		await dialog.getByRole('button', { name: 'Ferien eintragen' }).click();
		await expect(dialog).toBeHidden({ timeout: 15000 });
		for (const device of [page, second]) {
			const year = device
				.getByRole('main')
				.getByRole('strong')
				.filter({ hasText: /^20[0-9]{2}$/ })
				.first();
			const delta = 2027 - Number(await year.innerText());
			for (let i = 0; i < Math.abs(delta); i++)
				await device.getByRole('button', { name: delta > 0 ? 'Weiter' : 'Zurück', exact: true }).click();
		}
		const row = second.getByRole('row').filter({ hasText: 'Fritz Finanz' });
		await expect(row.getByRole('cell', { name: '23', exact: true })).toBeVisible({ timeout: 30000 });
		await row.getByRole('button', { name: 'Fritz Finanz' }).click();
		const sheet = second.getByRole('dialog');
		await sheet.getByRole('button', { name: 'Ferien stornieren' }).click();
		await sheet.getByLabel('Begründung').fill('Verschoben');
		await sheet.getByRole('button', { name: 'Ferien stornieren' }).click();
		await expect(sheet).toBeHidden();
		await expect(
			page.getByRole('row').filter({ hasText: 'Fritz Finanz' }).getByRole('cell', { name: '23', exact: true }),
		).toHaveCount(0, { timeout: 30000 });
	},
);

async function submitLogin(page: Page, email: string) {
	await page.goto('/#/login');
	await page.getByLabel('E-Mail-Adresse').fill(email);
	await page.getByLabel('Passwort', { exact: true }).fill(password);
	await page.getByRole('button', { name: 'Anmelden' }).click();
}

async function signInOnDevice(page: Page, email: string) {
	await submitLogin(page, email);
	await expectAuth(page).toHaveURL(/#\/dashboard/);
}

async function openNewContact(page: Page) {
	await page.getByRole('main').getByRole('button', { name: 'Neuer Kontakt', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Neuer Kontakt' }).getByLabel('Vorname')).toBeVisible();
}

async function saveContact(page: Page, firstName: string, lastName: string) {
	await page.getByLabel('Vorname').fill(firstName);
	await page.getByLabel('Nachname').fill(lastName);
	await page.getByRole('button', { name: 'Speichern' }).click();
	await expect(page.getByRole('heading', { level: 1, name: `${firstName} ${lastName}` })).toBeVisible();
}

test(
	'continues from email verification to a fresh sign-in with the second factor',
	{ tag: '@auth' },
	async ({ page }) => {
		// The integration suite covers the server transition. Exercise both client responses without depending on a legacy account.
		const verificationId = newId();
		let verified = false;
		await page.route('**/auth/refresh', (route) => route.fulfill({ status: 401 }));
		await page.route('**/auth/sign-in', (route) =>
			route.fulfill({
				json: verified ? { status: 'two_factor', challengeId: newId() } : { status: 'verify_email', verificationId },
			}),
		);
		const delayed = Promise.withResolvers<void>();
		await page.route('**/auth/verify-email', async (route) => {
			const input = route.request().postDataJSON();
			expect(input.verificationId).toBe(verificationId);
			if (input.code === '111111') await delayed.promise;
			verified = input.code === '654321';
			return route.fulfill(
				verified
					? {
							status: 401,
							json: { error: { code: 'error.verified_sign_in_required', message: 'Please sign in.' } },
						}
					: { status: 400, json: { error: { code: 'error.ws.invalid_code', message: 'Code invalid.' } } },
			);
		});
		const signIn = async () => {
			await page.getByLabel('E-Mail-Adresse').fill('second-factor@example.ch');
			await page.getByLabel('Passwort', { exact: true }).fill(password);
			await page.getByRole('button', { name: 'Anmelden' }).click();
		};
		await page.goto('/#/login');
		await signIn();
		const code = page.getByLabel('Code');
		await code.fill('000000');
		await page.getByRole('button', { name: 'Bestätigen' }).click();
		await expect(page.getByText('Der Code ist ungültig.', { exact: true })).toBeVisible();
		await expect(code).toHaveAccessibleDescription('Der Code ist ungültig.');
		await expect(code).toBeFocused();
		await expect(code).toHaveValue('000000');
		await expect(page.getByRole('link', { name: 'Zurück zur Anmeldung' })).toBeVisible();
		await code.fill('111111');
		await expect(code).toHaveAttribute('aria-invalid', 'false');
		await expect(code).not.toHaveAttribute('aria-describedby', 'code-error');
		const confirm = page.getByRole('button', { name: 'Bestätigen' });
		await confirm.click();
		try {
			await expect(confirm).toBeDisabled();
			await code.fill('654321');
		} finally {
			delayed.resolve();
		}
		await expect(confirm).toBeEnabled();
		await expect(code).toHaveValue('654321');
		await expect(code).toHaveAttribute('aria-invalid', 'false');
		await expect(page.getByText('Der Code ist ungültig.')).toHaveCount(0);
		await confirm.click();
		await expect(code).toHaveCount(0);
		await page.getByRole('link', { name: 'Anmelden' }).click();
		await signIn();
		await expect(page).toHaveURL(/#\/two-factor/);
		await expect(page.getByLabel('Code')).toBeVisible();
	},
);

test(
	'signs up against the API, onboards, survives a reload and signs out',
	{ tag: ['@auth', '@contacts', '@settings', '@smoke'] },
	async ({ page }, info) => {
		test.setTimeout(120_000);
		const email = `e2e-${Date.now()}@example.ch`;
		await signUpAndOnboard(page, email, 'E2E Praxis');
		await expect(page.getByText('E2E Praxis').first()).toBeVisible();

		expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('eyJ'); // no token in storage
		await page.reload();
		await expect(page).toHaveURL(/#\/dashboard/);
		await expect(page.getByText('E2E Praxis').first()).toBeVisible();

		await test.step('preserves business contact details and international addresses when removing an employer', () =>
			employmentEntryFlow(page, info));

		await test.step('offers only what the server carries out: billing at the provider, deletion through support', async () => {
			await page.goto('/#/settings/privacy');
			await expect(page.getByText('Die Löschung deines Benutzerkontos verlangst du beim Support.')).toBeVisible();
			await expect(page.getByRole('link', { name: 'Zu Hilfe & Support' })).toBeVisible();
			await expect(page.getByRole('button', { name: 'Konto endgültig löschen' })).toHaveCount(0);
			await page.goto('/#/settings/billing');
			await expect(page.getByRole('button', { name: 'Abo und Rechnungen verwalten' })).toBeVisible();
			await expect(page.getByText('Zahlungsmethode')).toHaveCount(0);
		});

		// With changes still waiting for upload, signing out asks first (and the test browser would cancel that):
		// wait until everything is saved, as a careful user would.
		await expect(page.getByRole('status', { name: 'Sync-Status' })).toContainText('Alles gespeichert', {
			timeout: 30_000,
		});
		await page.getByRole('button', { name: 'Kontomenü' }).click();
		await page.getByRole('menuitem', { name: 'Abmelden' }).click();
		// Signing out wipes the local database first, which takes a moment on a slow runner.
		await expect(page).toHaveURL(/#\/login/, { timeout: 15_000 });
		await page.reload();
		await expect(page).toHaveURL(/#\/login/);
		await test.step('offers a reset link for the signed-out account', async () => {
			await page.getByLabel('E-Mail-Adresse').fill(email);
			await page.getByRole('link', { name: 'Passwort vergessen?' }).click();
			await expect(page.getByLabel('E-Mail-Adresse')).toHaveValue(email);
			await page.getByRole('button', { name: 'Link senden' }).click();
			await expect(page.getByText('Öffne den Link darin', { exact: false })).toBeVisible();
			await expect(page.getByLabel('Code', { exact: true })).toHaveCount(0);
			const resetToken = /token=([A-Za-z0-9_%-]+)/.exec(await mailFor(email, /Passwort/i))?.[1];
			if (!resetToken) throw new Error('Missing password reset link');
			const link = '/#/forgot-password?token=' + resetToken;
			await page.setViewportSize({ width: 320, height: 750 });
			await page.goto(link);
			const field = page.getByLabel('Neues Passwort', { exact: true });
			const save = page.getByRole('button', { name: 'Passwort setzen' });
			await field.fill('NeuesBeispiel-123!');
			await save.click();
			await expect(page.getByRole('status').filter({ hasText: 'Dein Passwort wurde geändert' })).toBeVisible();
			await page.reload();
			await field.fill('NochEinBeispiel-456!');
			await save.click();
			const retry = page.getByRole('button', { name: 'Neuen Link anfordern' });
			await expect(retry).toBeFocused();
			await expect(field).toHaveCount(0);
			await retry.click();
			await expect(page.getByLabel('E-Mail-Adresse')).toBeFocused();
			await expect(page).toHaveURL(/#\/forgot-password$/);
		});
	},
);

test(
	'syncs contacts between devices, also after working offline',
	{ tag: ['@contacts', '@sync', '@smoke'] },
	async ({ page, openDevice, context }) => {
		const email = `sync-${Date.now()}@example.ch`;
		await signUpAndOnboard(page, email, 'Sync Praxis');

		// Wait for contact links inside the directory before starting the next action.
		await page.goto('/#/contacts');
		await expect(
			page
				.getByRole('main')
				.getByRole('link')
				.filter({ hasText: /\w+ \w+/ })
				.first(),
		).toBeVisible();

		await openNewContact(page);
		await expect(page.getByLabel('Telefon', { exact: true })).toHaveCount(0);
		await addContactField(page, 'Telefon');
		await page.getByLabel('Telefon', { exact: true }).fill('+41315550123');
		await addContactField(page, 'Rollen');
		await page.getByRole('switch', { name: 'Zuweiser:in' }).click();
		await saveContact(page, 'Lea', 'Synchron');
		const laptop = await openDevice(email);
		await laptop.goto('/#/contacts');
		await laptop.getByLabel('Name, E-Mail, Telefon, Ort …').fill('Synchron');
		await expect(laptop.getByRole('link', { name: 'Lea Synchron' })).toBeVisible({ timeout: 15_000 });

		await test.step('persists a referrer facet after upload and reload on the second device', async () => {
			const section = page.locator('[id="section-contact.referrer"]');
			await section.getByRole('button', { name: 'Feld hinzufügen' }).click();
			await page.getByRole('menuitem', { name: 'ZSR-Nummer', exact: true }).click();
			const zsr = section.getByLabel('ZSR-Nummer', { exact: true });
			await zsr.fill('B123456');
			const saved = page.waitForResponse(
				(r) =>
					r.url().endsWith('/sync/write') && r.status() === 200 && r.request().postData()?.includes('B123456') === true,
			);
			await zsr.press('Enter');
			await saved;
			await laptop.getByRole('link', { name: 'Lea Synchron' }).click();
			const persisted = laptop.locator('[id="section-contact.referrer"]').getByText('B123456', { exact: true });
			await expect(persisted).toBeVisible({ timeout: 20000 });
			await laptop.reload();
			await expect(persisted).toBeVisible();
		});

		// A previously loaded PWA can restart offline with its pending SQLite transaction.
		await page.getByRole('main').getByRole('link', { name: 'Kontakte', exact: true }).click();
		await openNewContact(page);
		await context.setOffline(true);
		await saveContact(page, 'Otto', 'Offline');
		// The party and its profile wait for upload. On phones the status lives in the drawer.
		await openSidebar(page);
		await expect(page.getByRole('status', { name: /Sync/ })).toContainText('2 Änderungen warten auf den Upload');
		await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
		await page.reload();
		await expect(page.getByRole('heading', { level: 1, name: 'Otto Offline' })).toBeVisible();
		await context.setOffline(false);
		await laptop.goto('/#/contacts');
		await laptop.getByLabel('Name, E-Mail, Telefon, Ort …').fill('Offline');
		await expect(laptop.getByRole('link', { name: 'Otto Offline' })).toBeVisible({ timeout: 30_000 });
	},
);

test(
	'syncs a document uploaded offline to another device',
	{ tag: ['@documents', '@sync', '@smoke'] },
	async ({ page, openDevice, context }) => {
		const email = `documents-${Date.now()}@example.ch`;
		await signUpAndOnboard(page, email, 'Dokumente Praxis');
		const laptop = await openDevice(email);
		await laptop.goto('/#/documents');
		await page.goto('/#/documents');
		const file = page.locator('input[type=file]');
		await expect(file).toBeAttached();
		await context.setOffline(true);
		const original = 'Termin bestätigt';
		await file.setInputFiles({
			name: 'Besuchsbericht.txt',
			mimeType: 'text/plain',
			buffer: Buffer.from(original),
		});
		await expect(page.getByText('Besuchsbericht.txt', { exact: true })).toBeVisible();
		await expect(laptop.getByText('Besuchsbericht.txt', { exact: true })).toHaveCount(0);
		await context.setOffline(false);
		const row = laptop.getByRole('listitem').filter({ hasText: 'Besuchsbericht.txt' });
		const dialog = laptop.getByRole('dialog');
		// Only the first upload needs to reach this device. Reopen after each commit without waiting for sync.
		await expect(row).toBeVisible({ timeout: 30000 });
		async function openVersion(content: string) {
			await row.getByText('Besuchsbericht.txt', { exact: true }).dblclick();
			await expect(dialog.getByText(content, { exact: true })).toBeVisible();
		}
		await openVersion(original);
		if (process.env.TEST_VERSIONED_FILES) {
			await laptop.keyboard.press('Escape');
			await row.click({ button: 'right' });
			await laptop.getByRole('menuitem', { name: 'Versionen' }).click();
			const revision = 'Zweite Version';
			await laptop
				.getByLabel('Neue Version hochladen')
				.setInputFiles({ name: 'revision.txt', mimeType: 'text/plain', buffer: Buffer.from(revision) });
			await expect(dialog.getByRole('listitem')).toHaveCount(2);
			await laptop.keyboard.press('Escape');
			await openVersion(revision);
			await dialog.getByRole('button', { name: 'Versionen' }).click();
			const restored = laptop.waitForResponse(
				(response) => response.url().endsWith('/commit') && response.request().method() === 'POST',
			);
			await dialog.getByRole('button', { name: 'Wiederherstellen' }).click();
			const { id } = (await (await restored).json()) as { id: string };
			await expect(dialog.getByRole('listitem')).toHaveCount(3);
			await laptop.keyboard.press('Escape');
			const preview = laptop.waitForRequest(
				(request) => request.method() === 'GET' && request.url().endsWith('/download'),
			);
			await openVersion(original);
			expect((await preview).url()).toContain('/versions/' + id + '/download');
			const download = laptop.waitForEvent('download');
			await dialog.getByRole('button', { name: 'Herunterladen' }).click();
			expect(readFileSync(await (await download).path(), 'utf8')).toBe(original);
		}
	},
);

test(
	'moves an existing local task to sync on the next sign-in',
	{ tag: ['@planner', '@sync'] },
	async ({ page, openDevice }) => {
		const email = `upgrade-${Date.now()}@example.ch`;
		await signUpAndOnboard(page, email, 'Migration Praxis');
		const storedTenant = await page.evaluate(
			() => JSON.parse(localStorage.getItem('clinks.workspace.session')!).tenantId,
		);
		expect(storedTenant).toMatch(/^[a-f0-9-]{36}$/);
		const title = 'Aufgabe aus Phase 3';
		await page.evaluate(
			({ id, title, tenantId }) => {
				const key = 'clinks.workspace.database.v2';
				const data = JSON.parse(localStorage.getItem(key) ?? '{"tasks":[]}');
				const now = new Date().toISOString();
				data.tasks.push({
					id,
					tenantId,
					title,
					description: '',
					revision: 1,
					createdAt: now,
					updatedAt: now,
					status: 'todo',
					priority: 'medium',
					assigneeIds: [],
					labels: [],
					order: 0,
					dueDate: null,
					checklist: [],
					partyId: null,
				});
				localStorage.setItem(key, JSON.stringify(data));
			},
			{ id: newId(), title, tenantId: storedTenant },
		);
		await page.reload();
		await expect
			.poll(() =>
				page.evaluate(
					(title) =>
						JSON.parse(localStorage.getItem('clinks.workspace.database.v2')!).tasks.some(
							(row: { title: string }) => row.title === title,
						),
					title,
				),
			)
			.toBe(false);
		const laptop = await openDevice(email);
		await laptop.goto('/#/planner');
		await expect(laptop.getByText(title, { exact: true })).toBeVisible({ timeout: 15_000 });
	},
);

test(
	'shows board presence and stores shared planning notes',
	{ tag: ['@collab', '@planner'] },
	async ({ page, openDevice }) => {
		test.skip(!process.env.VITE_COLLAB_URL, 'Requires the collaboration server');
		const email = `collab-${Date.now()}@example.ch`;
		await signUpAndOnboard(page, email, 'Collab Praxis');
		const other = await openDevice(email);
		const notes = (device: Page) => device.locator('summary').filter({ hasText: 'Gemeinsame Planungsnotizen' });
		const openBoard = async (device: Page) => {
			await device.goto('/#/planner');
			await notes(device).click();
		};
		await openBoard(page);
		await openBoard(other);
		await expect(other.getByText('Anwesend: 2')).toBeVisible();
		await page.locator('[contenteditable=true]').fill('Gemeinsamer Wochenplan');
		await expect(other.locator('[contenteditable=true]')).toHaveText('Gemeinsamer Wochenplan');
		// A same-document navigation can finish before the board has released its editor and connection.
		for (const device of [page, other]) {
			await device.goto('/#/dashboard');
			await expect(device.getByRole('heading', { level: 1, name: /Erika/ })).toBeVisible();
			await expect(notes(device)).toHaveCount(0);
		}
		await openBoard(other);
		await expect(other.locator('[contenteditable=true]')).toHaveText('Gemeinsamer Wochenplan');
	},
);

const apiUrl = process.env.VITE_API_URL ?? 'http://localhost:8787';

/** One call to the API, as a script would make it: the token goes in, JSON comes back. */
async function api<T>(method: string, path: string, options: { token?: string; body?: unknown } = {}): Promise<T> {
	const response = await fetch(`${apiUrl}${path}`, {
		method,
		headers: {
			'X-Clinks-Client': 'web',
			...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
			...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
		},
		body: options.body === undefined ? undefined : JSON.stringify(options.body),
	});
	const text = await response.text();
	if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
	return (text ? JSON.parse(text) : null) as T;
}

/** The newest mail to `email` whose subject matches, with its full text. */
async function mailFor(email: string, subject: RegExp): Promise<string> {
	for (let attempt = 0; attempt < 40; attempt++) {
		const response = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
		const { messages } = (await response.json()) as { messages: { ID: string; Subject: string }[] };
		const match = messages.find((message) => subject.test(message.Subject));
		if (match) {
			const message = (await (await fetch(`${mailpit}/api/v1/message/${match.ID}`)).json()) as { Text: string };
			return message.Text;
		}
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
	throw new Error(`no mail «${subject}» to ${email}`);
}

test(
	'releases the Spitex plan: staff get their own visits on their device, and lose them again',
	{ tag: ['@spitex', '@sync'] },
	async ({ openDevice }) => {
		test.setTimeout(180_000);
		const stamp = Date.now();
		const plannerEmail = `plan-${stamp}@example.ch`;
		const staffEmail = `staff-${stamp}@example.ch`;
		const write = (token: string, ops: unknown[]) => api('POST', '/sync/write', { token, body: { ops } });

		// A planner with a Spitex tenant, a role that only sees its own visits, and one staff member in it.
		const signUp = await api<{ verificationId: string }>('POST', '/auth/sign-up', {
			body: { firstName: 'Paula', lastName: 'Planerin', email: plannerEmail, password },
		});
		const verified = await api<{ accessToken: string }>('POST', '/auth/verify-email', {
			body: { verificationId: signUp.verificationId, code: await codeFor(plannerEmail) },
		});
		const tenant = await api<{ tenantId: string }>('POST', '/tenants', {
			token: verified.accessToken,
			body: { name: 'Spitex Freigabe', industry: 'spitex', modules: ['spitex', 'planner'] },
		});
		const planner = (
			await api<{ accessToken: string }>('POST', '/me/tenant', {
				token: verified.accessToken,
				body: { tenantId: tenant.tenantId },
			})
		).accessToken;
		const plannerId = (await api<{ user: { id: string } }>('GET', '/me', { token: planner })).user.id;
		const role = await api<{ id: string }>('POST', '/tenant/roles', {
			token: planner,
			body: { id: null, name: 'Spitex-Mitarbeitende', permissions: ['spitex.own.read'] },
		});
		await api('POST', '/tenant/invitations', { token: planner, body: { email: staffEmail, roleId: role.id } });
		const invitation = /invitation\/([A-Za-z0-9_%-]+)/.exec(await mailFor(staffEmail, /Einladung/))![1];
		await api('POST', `/invitations/${invitation}/accept`, {
			body: { firstName: 'Stefan', lastName: 'Staff', password },
		});
		const staffToken = (
			await api<{ session: { accessToken: string } }>('POST', '/auth/sign-in', {
				body: { email: staffEmail, password },
			})
		).session.accessToken;
		const staffId = (await api<{ user: { id: string } }>('GET', '/me', { token: staffToken })).user.id;

		// Next week: one client and one visit for the staff member, still a draft.
		const monday = new Date();
		monday.setUTCDate(monday.getUTCDate() + ((8 - monday.getUTCDay()) % 7 || 7));
		const weekStart = monday.toISOString().slice(0, 10);
		const tuesday = new Date(`${weekStart}T09:00:00.000Z`);
		tuesday.setUTCDate(tuesday.getUTCDate() + 1);
		const [clientId, visitId, releaseId] = [newId<string>(), newId<string>(), newId<string>()];
		const [doctorId, insurerId] = [newId<string>(), newId<string>()];
		const link = (linkedId: string, kind: string) => ({
			op: 'PUT',
			table: 'party_links',
			id: newId<string>(),
			data: { party_id: clientId, linked_party_id: linkedId, kind, role: 'client', note: '' },
		});
		await write(planner, [
			...partyOps(clientId, {
				firstName: 'Rosa',
				lastName: 'Klientin',
				email: 'rosa@example.ch',
				phone: '+41 32 555 01 01',
				address: { street: 'Seeweg', houseNumber: '5', zip: '3250', city: 'Lyss' },
				notes: 'Nur für die Planung',
			}),
			{ op: 'PUT', table: 'party_roles', id: newId<string>(), data: { party_id: clientId, role: 'client' } },
			...partyOps(doctorId, { firstName: 'Dr. med. Remo', lastName: 'Arzt', phone: '+41 32 555 09 09' }),
			...partyOps(insurerId, { organization: 'Geheime Kasse' }),
			link(doctorId, 'gp'),
			link(insurerId, 'insurer'),
			{
				op: 'PUT',
				table: 'appointments',
				id: visitId,
				data: {
					title: 'Rosa Klientin',
					kind: 'spitex',
					status: 'planned',
					party_id: clientId,
					assignee_id: staffId,
					starts_at: tuesday.toISOString(),
					ends_at: new Date(tuesday.getTime() + 45 * 60_000).toISOString(),
					location: '',
					notes: 'Schlüssel beim Nachbarn',
					service: 'basic_care',
				},
			},
		]);

		const staff = await openDevice(staffEmail);
		await staff.goto(`/#/visits?week=${weekStart}`);
		const pending = staff.getByText(/Der Plan für KW \d+ ist noch in Arbeit/);
		const visit = staff.getByRole('listitem').filter({ hasText: 'Rosa Klientin' });
		await expect(pending).toBeVisible({ timeout: 30_000 });
		await expect(staff.getByRole('status', { name: 'Sync-Status' })).toContainText('Alles gespeichert', {
			timeout: 30_000,
		});
		await expect(visit).toHaveCount(0);

		// The planner sees the draft in the plan.
		const plan = await openDevice(plannerEmail);
		await plan.goto(`/#/spitex?date=${tuesday.toISOString().slice(0, 10)}`);
		const status = plan.getByRole('status').filter({ hasText: /KW \d+ ·/ });
		await expect(status).toContainText('Entwurf', { timeout: 30_000 });
		await expect(plan.getByRole('button', { name: /Rosa Klientin/ }).first()).toBeVisible({ timeout: 30_000 });

		// Released: the visit arrives on the staff member's device with what they need of the client, and a mail goes out.
		await write(planner, [
			{
				op: 'PUT',
				table: 'spitex_week_releases',
				id: releaseId,
				data: { week_start: weekStart, released_by: plannerId },
			},
		]);
		await expect(visit).toBeVisible({ timeout: 30_000 });
		await expect(visit).toContainText('Seeweg 5, 3250 Lyss');
		await expect(visit).toContainText('+41 32 555 01 01');
		await expect(visit).toContainText('Schlüssel beim Nachbarn');
		// Whom to call comes along: the GP with the number, but not the insurer.
		await expect(visit).toContainText('Dr. med. Remo Arzt');
		await expect(visit).toContainText('+41 32 555 09 09');
		await expect(staff.getByText('Geheime Kasse')).toHaveCount(0);
		await expect(status).toContainText('Freigegeben', { timeout: 30_000 });
		const mail = await mailFor(staffEmail, /Dein Einsatzplan für KW \d+ ist da/);
		expect(mail).toContain(`/#/visits?week=${weekStart}`);
		expect(mail).not.toContain('Rosa');
		// Nothing else of the client reached the device: no contacts, no plan.
		await staff.goto('/#/contacts');
		await expect(staff.getByText('Kein Zugriff')).toBeVisible();
		await staff.goto(`/#/visits?week=${weekStart}`);
		await expect(visit).toBeVisible();

		// Given to someone else, it leaves the device; given back, it returns.
		await write(planner, [{ op: 'PATCH', table: 'appointments', id: visitId, data: { assignee_id: plannerId } }]);
		await expect(staff.getByText('Keine Einsätze in dieser Woche')).toBeVisible({ timeout: 30_000 });
		// Listing a reserve must not return the client to the staff device until a planner actually confirms takeover.
		await plan
			.getByRole('grid', { name: /Paula Planerin/ })
			.getByRole('button', { name: /Rosa Klientin/ })
			.dblclick();
		await plan
			.getByRole('dialog', { name: 'Termin bearbeiten' })
			.getByRole('button', { name: 'Springer-Reserve' })
			.click();
		const reserve = plan.getByRole('dialog', { name: 'Springer-Reserve' });
		await reserve.getByRole('button', { name: 'Reserve festlegen' }).click();
		await reserve.getByRole('combobox', { name: 'Person hinzufügen' }).click();
		await plan.getByRole('option', { name: /Stefan Staff/ }).click();
		await reserve.getByRole('button', { name: 'Speichern' }).click();
		await expect(reserve.getByRole('listitem')).toContainText('Als Nächstes');
		await expect(visit).toHaveCount(0);
		await expect(staff.getByRole('button', { name: 'Springer-Reserve' })).toHaveCount(0);
		await reserve.getByRole('button', { name: 'Übernahme bestätigen' }).click();
		await plan
			.getByRole('dialog', { name: 'Übernahme bestätigen' })
			.getByRole('button', { name: 'Übernahme bestätigen' })
			.click();
		await expect(reserve.getByRole('listitem')).toContainText('Übernahme bestätigt');
		await expect(visit).toBeVisible({ timeout: 30_000 });
		await expect(visit).toContainText('Geändert');

		// Withdrawn: the week is a draft again and gone from the device.
		await write(planner, [{ op: 'DELETE', table: 'spitex_week_releases', id: releaseId }]);
		await expect(pending).toBeVisible({ timeout: 30_000 });
		await expect(visit).toHaveCount(0);
		await expect(status).toContainText('Entwurf', { timeout: 30_000 });
	},
);

let practiceOwner: Promise<string> | undefined;

/** The six-digit code an authenticator app shows for this key now (RFC 6238: SHA-1, 30 seconds). */
function totp(key: string): string {
	const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
	const bits = [...key.replace(/=+$/u, '').toUpperCase()].map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0'));
	const secret = Buffer.from(
		bits
			.join('')
			.match(/.{8}/gu)!
			.map((byte) => parseInt(byte, 2)),
	);
	const counter = Buffer.alloc(8);
	counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
	const mac = createHmac('sha1', secret).update(counter).digest();
	const offset = mac[mac.length - 1] & 15;
	return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

async function registerPracticeOwner() {
	const email = `practice-owner-${newId<string>()}@example.ch`;
	const signUp = await api<{ verificationId: string }>('POST', '/auth/sign-up', {
		body: { firstName: 'Praxis', lastName: 'Einrichtung', email, password },
	});
	const verified = await api<{ accessToken: string }>('POST', '/auth/verify-email', {
		body: { verificationId: signUp.verificationId, code: await codeFor(email) },
	});
	return verified.accessToken;
}

async function practiceInvitation(email: string, name: string) {
	// Each scenario gets an independent practice and clinician from one verified provisioner.
	const owner = await (practiceOwner ??= registerPracticeOwner());
	const tenant = await api<{ tenantId: string }>('POST', '/tenants', {
		token: owner,
		body: { name, industry: 'physio', modules: ['physio', 'finance'] },
	});
	const { accessToken } = await api<{ accessToken: string }>('POST', '/me/tenant', {
		token: owner,
		body: { tenantId: tenant.tenantId },
	});
	const { roles } = await api<{ roles: { id: string; kind: string }[] }>('GET', '/tenant/team', { token: accessToken });
	const admin = roles.find((role) => role.kind === 'administrator');
	if (!admin) throw new Error('Practice is missing its administrator role');
	await api('POST', '/tenant/invitations', { token: accessToken, body: { email, roleId: admin.id } });
	const invitation = /invitation\/([A-Za-z0-9_%-]+)/.exec(await mailFor(email, /Einladung/))?.[1];
	if (!invitation) throw new Error('Practice invitation is missing its acceptance link');
	return invitation;
}

async function physiotherapyTenant(email: string, name: string) {
	const invitation = await practiceInvitation(email, name);
	const accepted = await api<{ session: { accessToken: string } }>('POST', `/invitations/${invitation}/accept`, {
		body: { firstName: 'Fritz', lastName: 'Finanz', password },
	});
	return accepted.session.accessToken;
}

test('checks the public file grant again after previewing a document', { tag: '@documents' }, async ({ page }) => {
	const token = await physiotherapyTenant('document-' + newId<string>() + '@example.ch', 'Praxis Text');
	const { user } = await api<{ user: { id: string } }>('GET', '/me', { token });
	const id = newId<string>();
	await api('POST', '/sync/write', {
		token,
		body: {
			ops: [
				{
					op: 'PUT',
					table: 'documents',
					id,
					data: {
						name: 'Bericht.txt',
						mime_type: 'text/plain',
						size: 7,
						data_url: 'data:text/plain;base64,QmVyaWNodA==',
						targets: '[]',
						uploaded_by: user.id,
					},
				},
			],
		},
	});
	const grant = await api<{ url: string; id: string }>('POST', '/documents/' + id + '/shares', {
		token,
		body: { days: 7 },
	});
	await page.goto('/' + new URL(grant.url).hash);
	await page.getByRole('button', { name: 'Vorschau', exact: true }).click();
	await expect(page.getByRole('dialog').locator('pre')).toHaveText('Bericht');
	await page.keyboard.press('Escape');
	await api('DELETE', '/document-shares/' + grant.id, { token });
	await page.getByRole('button', { name: 'Herunterladen' }).click();
	await expect(page.getByRole('heading', { name: 'Link nicht verfügbar' })).toBeVisible();
	await expect(page.getByRole('main')).not.toContainText('Bericht.txt');
});

test(
	'sends an invoice as a secure link the recipient opens, and books its payment from a camt.054',
	{ tag: ['@finance', '@mail'] },
	async ({ browser, page: office }) => {
		test.setTimeout(180_000);
		const email = `rechnung-${Date.now()}@example.ch`;
		const recipient = `patient-${Date.now()}@example.ch`;
		const token = await physiotherapyTenant(email, 'Physio Versand');
		await api('POST', '/tenant/settings', { token, body: { iban: 'CH93 0076 2011 6238 5295 7' } });
		const [partyId, invoiceId] = [newId<string>(), newId<string>()];
		await api('POST', '/sync/write', {
			token,
			body: {
				ops: [
					...partyOps(partyId, {
						firstName: 'Paula',
						lastName: 'Patientin',
						email: recipient,
						address: { street: 'Seeweg', houseNumber: '5', zip: '3250', city: 'Lyss' },
					}),
					{
						op: 'PUT',
						table: 'invoices',
						id: invoiceId,
						data: {
							number: '',
							kind: 'invoice',
							party_id: partyId,
							issue_date: '2026-11-20',
							due_date: '2026-12-20',
							status: 'open',
							lines: JSON.stringify([{ description: 'Physiotherapie', quantity: 1, unitPrice: 12000, vatRate: 0 }]),
							payments: '[]',
							notes: '',
							appointment_ids: '[]',
							service_from: '2026-11-02',
							service_to: '2026-11-20',
						},
					},
				],
			},
		});

		// The workspace sends it from the invoice page; Physio picks the secure link.
		await signInOnDevice(office, email);
		await office.goto(`/#/finance/invoices/${invoiceId}`);
		await expect(office.getByText('PDF/A archiviert')).toBeVisible({ timeout: 20_000 });
		const number = (await office.getByRole('heading', { level: 1 }).innerText()).replace('Rechnung ', '');
		await office.getByRole('button', { name: 'Senden', exact: true }).click();
		const dialog = office.getByRole('dialog');
		await expect(dialog.getByRole('radio', { name: /Sicherer Link/ })).toBeChecked();
		await dialog.getByRole('button', { name: 'Senden' }).click();
		await expect(office.getByText(`Rechnung ${number} an ${recipient} gesendet`)).toBeVisible();

		// The recipient: the mail names no amount; the link opens with the postcode only.
		const mail = await mailFor(recipient, new RegExp(`Rechnung ${number} von Physio Versand`));
		expect(mail).not.toMatch(/120|Physiotherapie/);
		// It went through the outbox: the send log knows it was handed over.
		await expect
			.poll(
				async () =>
					(await api<{ delivery: string }[]>('GET', `/finance/invoices/${invoiceId}/sends`, { token }))[0]?.delivery,
			)
			.toBe('sent');
		const link = /(\/#\/invoice-link\/[A-Za-z0-9_%-]+)/.exec(mail)![1];
		await test.step('The recipient downloads the archived invoice', async () => {
			const guest = await browser.newPage();
			try {
				await guest.goto(link);
				await expect(guest.getByRole('heading', { level: 1, name: `Rechnung ${number}` })).toBeVisible();
				await guest.getByLabel('Postleitzahl').fill('3251');
				await guest.getByRole('button', { name: 'PDF herunterladen' }).click();
				await expect(guest.getByText('Die Postleitzahl stimmt nicht.')).toBeVisible();
				await guest.getByLabel('Postleitzahl').fill('3250');
				const preview = guest.getByRole('button', { name: 'Vorschau', exact: true });
				await preview.press('Enter');
				await expect(guest.getByRole('dialog').locator('canvas')).toBeVisible();
				await guest.keyboard.press('Escape');
				await expect(preview).toBeFocused();
				const download = guest.waitForEvent('download');
				await guest.getByRole('button', { name: 'PDF herunterladen' }).click();
				expect((await download).suggestedFilename()).toBe(`Rechnung ${number}.pdf`);
			} finally {
				await guest.close();
			}
		});

		// The bank file books the payment by its Creditor Reference.
		const { creditorReference } = await import('@clinks/domain/qr-bill');
		const fixture = readFileSync(
			new URL('../../../../packages/domain/test/fixtures/camt054.xml', import.meta.url),
			'utf8',
		);
		const content = fixture
			.replace('RF61 2026 0043', creditorReference(number))
			.replaceAll('>50.00<', '>120.00<')
			.replaceAll('ZV20261205', `ZV${Date.now()}`);
		await office.getByRole('main').getByRole('link', { name: 'Finanzen', exact: true }).click();
		const finance = office.getByRole('navigation', { name: 'Finanzen', exact: true });
		await finance.getByRole('link', { name: 'Zahlungseingang' }).click();
		await expect(office.getByRole('heading', { name: 'Bankdatei importieren' })).toBeVisible();
		await office
			.getByLabel('Datei wählen')
			.setInputFiles({ name: 'camt054.xml', mimeType: 'application/xml', buffer: Buffer.from(content) });
		await expect(office.getByText(/camt054\.xml: 3 Gutschriften, 1 verbucht/)).toBeVisible();
		await finance.getByRole('link', { name: 'Rechnungen' }).click();
		// The payment and the delivery history load independently. A temporary history outage must offer a retry.
		const sendsPath = '/finance/invoices/' + invoiceId + '/sends';
		await office.route('**' + sendsPath, (route) => route.fulfill({ status: 503 }), { times: 1 });
		await office.getByRole('link', { name: number, exact: true }).click();
		const retry = office.getByRole('alert').getByRole('button', { name: 'Erneut versuchen' });
		await expect(retry).toBeVisible();
		const log = office.waitForResponse((response) => new URL(response.url()).pathname.endsWith(sendsPath));
		await retry.click();
		const response = await log;
		expect(response.status()).toBe(200);
		expect(await response.json()).toEqual(
			expect.arrayContaining([expect.objectContaining({ openedAt: expect.any(String), openCount: 2 })]),
		);
		await expect(office.getByText('Bezahlt', { exact: true }).first()).toBeVisible({ timeout: 20_000 });
		await expect(office.getByText(/^Geöffnet am /)).toBeVisible();
	},
);

test(
	'signs a reader up with double opt-in, sends them a campaign and lets their mail app unsubscribe them',
	{ tag: ['@mail', '@contacts'] },
	async ({ page, openDevice }) => {
		test.setTimeout(180_000);
		const owner = `newsletter-${newId()}@example.ch`;
		const reader = `leserin-${newId()}@example.org`;
		await signUpAndOnboard(page, owner, 'Praxis Rundbrief');
		// The sign-up form gives the label «Newsletter», which the campaign then picks as its audience.
		await page.goto('/#/settings/labels');
		const tags = page.getByRole('region', { name: 'Etiketten', exact: true });
		const uploaded = page.waitForResponse(
			(response) =>
				response.request().method() === 'POST' &&
				new URL(response.url()).pathname.endsWith('/sync/write') &&
				response.status() === 200,
		);
		await tags.getByRole('textbox', { name: 'Neuer Wert in «Etiketten»' }).fill('Newsletter');
		await tags.getByRole('button', { name: 'Hinzufügen' }).click();
		await expect(tags.getByRole('listitem').filter({ hasText: 'Newsletter' })).toHaveCount(1);
		await uploaded;
		await test.step('A cold link opens mail settings only after its workspace is selected', async () => {
			await page.goto('about:blank');
			const release = Promise.withResolvers<void>();
			await page.route(
				'**/me/tenant',
				async (route) => {
					await release.promise;
					await route.continue();
				},
				{ times: 1 },
			);
			const selecting = page.waitForRequest(
				(request) => request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/me/tenant'),
			);
			try {
				await page.goto('/#/settings/mail', { waitUntil: 'domcontentloaded' });
				await selecting;
				await expect(page.getByRole('heading', { name: 'E-Mail', exact: true })).toHaveCount(0);
			} finally {
				release.resolve();
			}
			await expect(page.getByRole('button', { name: 'Anmeldeformular erstellen' })).toBeVisible();
		});
		await page.getByRole('button', { name: 'Anmeldeformular erstellen' }).click();
		const formDialog = page.getByRole('dialog', { name: 'Anmeldeformular' });
		await formDialog.getByRole('checkbox', { name: 'Newsletter', exact: true }).check();
		await formDialog.getByRole('button', { name: 'Speichern' }).click();
		const form = await page.getByRole('link', { name: /#\/newsletter\// }).getAttribute('href');

		const visitor = await openDevice();
		await visitor.goto(form!);
		await visitor.getByLabel('Vorname').fill('Rita');
		await visitor.getByLabel('Nachname').fill('Leser');
		await visitor.getByRole('textbox', { name: 'E-Mail' }).fill(reader);
		await visitor.getByRole('checkbox').check();
		await visitor.getByRole('button', { name: 'Anmelden' }).click();
		await expect(visitor.getByRole('heading', { name: 'Bitte bestätigen Sie die Mail' })).toBeVisible();
		const optin = await mailFor(reader, /Bitte bestätigen Sie Ihre Anmeldung bei Praxis Rundbrief/);
		await visitor.goto(/(\/#\/newsletter\/confirm\/[A-Za-z0-9_%-]+)/.exec(optin)![1]);
		await expect(visitor.getByText(/Danke! Sie erhalten ab jetzt den Newsletter/)).toBeVisible();
		await visitor.reload();
		await expect(visitor.getByRole('heading', { name: 'Bestätigungslink nicht mehr gültig' })).toBeVisible();
		await expect(visitor.getByText(/ist nichts weiter nötig/)).toBeVisible();

		await page.goto('/#/contacts');
		await page.getByRole('searchbox', { name: 'Name, E-Mail, Telefon, Ort …' }).fill('Rita Leser');
		await page.getByRole('link', { name: 'Rita Leser' }).first().click();
		await selectNewsletterAddress(page, reader, `work-${reader}`);

		// Alone in the workspace, the owner approves their own campaign.
		await page.goto('/#/mail/campaigns');
		await page.getByRole('button', { name: 'Neue Kampagne' }).first().click();
		await expect(page).toHaveURL(/#\/mail\/campaigns\/[0-9a-f-]{36}/);
		await page.getByRole('checkbox', { name: /^Newsletter/ }).check();
		// Wait for the double-opt-in subscriber to sync before submitting the campaign for review.
		await expect(page.getByRole('tab', { name: /Empfänger.*1/ })).toBeVisible({ timeout: 15_000 });
		await page.getByLabel('Betreff').fill('Neuigkeiten für {vorname} aus der Praxis');
		// The step goes to the server once the edits are uploaded; the new status then syncs back.
		await page.getByRole('button', { name: 'Zur Prüfung einreichen' }).click();
		await expect(page.getByText('Zur Prüfung eingereicht')).toBeVisible({ timeout: 20_000 });
		await page.getByRole('button', { name: 'Freigeben' }).click();
		await expect(page.getByText('Kampagne freigegeben')).toBeVisible();
		await page.getByRole('tab', { name: /Prüfung/ }).click();
		await page.getByRole('button', { name: 'Jetzt an 1 senden' }).click();
		await expect(page.getByText('Kampagne geht jetzt raus')).toBeVisible();

		// The worker expands due campaigns every 30 seconds.
		let id: string | undefined;
		for (let attempt = 0; attempt < 120 && !id; attempt++) {
			const { messages } = (await (
				await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${reader}`)}`)
			).json()) as { messages: { ID: string; Subject: string }[] };
			id = messages.find((message) => message.Subject === 'Neuigkeiten für Rita aus der Praxis')?.ID;
			if (!id) await new Promise((resolve) => setTimeout(resolve, 500));
		}
		const headers = (await (await fetch(`${mailpit}/api/v1/message/${id}/headers`)).json()) as Record<string, string[]>;
		expect(headers['List-Unsubscribe-Post']).toEqual(['List-Unsubscribe=One-Click']);
		const oneClick = /^<(.+)>$/.exec(headers['List-Unsubscribe'][0])![1];
		// What a mail app does for «Abmelden» (RFC 8058).
		const response = await fetch(oneClick, {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body: 'List-Unsubscribe=One-Click',
		});
		expect(response.status).toBe(204);
		await visitor.goto(`/#/unsubscribe/${oneClick.split('/').at(-1)}`);
		await expect(visitor.getByRole('heading', { name: 'Sie sind abgemeldet' })).toBeVisible();
	},
);

test(
	'loads contracts automatically after a newly created patient reaches the server',
	{ tag: ['@physio', '@contracts', '@sync'] },
	async ({ page }) => {
		const email = `patient-sync-${newId()}@example.ch`;
		await acceptInvitation(page, await practiceInvitation(email, 'Praxis Synchronisation'), password);
		await page.goto('/#/physio');
		await page.getByRole('button', { name: 'Neue:r Patient:in' }).click();

		// The chart opens from local data while the API still has no patient.
		const uploadStarted = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		await page.route('**/sync/write', async (route) => {
			const { ops } = route.request().postDataJSON() as { ops: { table: string }[] };
			if (ops.some((op) => op.table === 'parties')) {
				uploadStarted.resolve();
				await release.promise;
			}
			await route.continue();
		});
		const section = page.locator('[id="section-patient.contracts"]');
		const firstLoad = page.waitForResponse(
			(response) =>
				response.request().method() === 'GET' &&
				new URL(response.url()).pathname.endsWith('/contracts') &&
				new URL(response.url()).searchParams.has('partyId'),
		);
		try {
			await saveContact(page, 'Livia', 'Vertragstest');
			await uploadStarted.promise;
			expect((await firstLoad).status()).toBe(404);
			await expect(section.getByRole('button', { name: 'Vertrag erstellen' })).toBeDisabled();
			await expect(section.locator('[aria-busy="true"]:visible')).toBeVisible();
			await expect(section.getByRole('button', { name: 'Erneut versuchen' })).toHaveCount(0);
		} finally {
			release.resolve();
		}
		await expect(section.getByText('Für diese Person sind noch keine Verträge erfasst.')).toBeVisible({
			timeout: 20_000,
		});
		await expect(section.getByRole('button', { name: 'Vertrag erstellen' })).toBeEnabled();
	},
);

test(
	'a patient signs the issued text on a separate device and the practice retrieves the archived PDF',
	{ tag: ['@physio', '@contracts', '@documents'] },
	async ({ page, request }) => {
		test.setTimeout(120_000);
		const email = `physio-sign-${Date.now()}@example.ch`;
		const tenant = await physiotherapyTenant(email, 'Praxis am See');
		const id = newId<string>();
		await api('POST', '/sync/write', {
			token: tenant,
			body: {
				ops: [
					...partyOps(id, { firstName: 'Andrea', lastName: 'Beispiel' }),
					{ op: 'PUT', table: 'party_roles', id: newId<string>(), data: { party_id: id, role: 'patient' } },
				],
			},
		});
		const template = await api<{ id: string }>('POST', '/contracts/templates', {
			token: tenant,
			body: { title: 'Therapievertrag', scope: 'physio', kind: 'editor', requestId: newId<string>() },
		});
		await api('POST', '/contracts/templates/' + template.id + '/versions', {
			token: tenant,
			body: {
				requestId: newId<string>(),
				documentJson: contractTextDocument(
					[
						'Ich vereinbare die beschriebenen Leistungen.',
						...Array.from({ length: 55 }, (_, i) => `Testabschnitt ${i + 1}`),
					].join('\n'),
				),
				signerRoles: [{ key: 'patient', label: 'Patient:in', kind: 'external', order: 1, required: true }],
				fields: [
					{ id: 'signature', label: 'Unterschrift', type: 'signature', roleKey: 'patient', required: true },
					{ id: 'place', label: 'Ort', type: 'place', roleKey: 'patient', required: true },
				],
			},
		});
		const contract = await api<{ id: string; links: { url: string }[] }>('POST', '/contracts', {
			token: tenant,
			body: {
				requestId: newId<string>(),
				templateId: template.id,
				partyId: id,
				delivery: 'link',
				signers: [{ roleKey: 'patient', signerName: 'Andrea Beispiel', partyId: id }],
			},
		});
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(contract.links[0].url);
		await expect(page.getByRole('heading', { name: 'Therapievertrag' })).toBeVisible();
		await expect(page.getByText('Ich vereinbare die beschriebenen Leistungen.')).toBeVisible();
		await expect(page).toHaveURL(/#\/contract-sign\//);
		await page.getByRole('button', { name: 'Unterschrift', exact: true }).click();
		const modal = page.getByRole('dialog', { name: 'Unterschrift', exact: true });
		const pad = modal.locator('canvas');
		const box = (await pad.boundingBox())!;
		const touch = await page.context().newCDPSession(page);
		await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
		for (const [type, x, y] of [
			['touchStart', 10, 15],
			['touchMove', 28, 38],
			['touchMove', 59, 12],
		] as const)
			await touch.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: box.x + x, y: box.y + y }] });
		await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await touch.detach();
		await modal.getByRole('button', { name: 'Unterschrift übernehmen' }).click();
		await page.getByLabel('Ort', { exact: true }).fill('Winterthur');
		await page.getByRole('checkbox').check();
		const path = '**/public/contracts/sign/*/submit';
		let original: unknown;
		await page.route(
			path,
			async (route) => {
				const accepted = await route.fetch();
				expect(accepted.status()).toBe(200);
				original = await accepted.json();
				await route.abort('failed');
			},
			{ times: 1 },
		);
		await page.getByRole('button', { name: 'Verbindlich unterschreiben' }).click();
		await expect(page.getByLabel('Ort', { exact: true })).toBeDisabled();
		const receipt = page.waitForResponse(path);
		await page.getByRole('button', { name: 'Erneut versuchen' }).click();
		expect(await (await receipt).json()).toEqual(original);
		await expect(page.getByRole('heading', { name: 'Vertrag abgeschlossen' })).toBeVisible();
		await page.reload();
		await expect(page.getByRole('button', { name: 'Unterschriebenes PDF herunterladen' })).toBeVisible();
		const pdf = await request.get(apiUrl + '/contracts/' + contract.id + '/pdf', {
			headers: { Authorization: 'Bearer ' + tenant, 'X-Clinks-Client': 'web' },
		});
		expect(pdf.status()).toBe(200);
		expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');

		await signInOnDevice(page, email);
		// Opening the patient's file is reported to the access log.
		const reported = page.waitForResponse((r) => r.url().endsWith('/parties/opened') && r.status() === 200);
		await page.goto('/#/physio/' + id);
		expect(await (await reported).json()).toEqual({ recorded: 1 });
		let downloads = 0;
		page.on('download', () => downloads++);
		const preview = page.getByRole('button', { name: 'PDF-Vorschau', exact: true });
		// A signed row must leave its title and status readable alongside both PDF actions, even in a narrow file.
		const summary = page.getByRole('button', { name: /^Therapievertrag/ });
		for (const width of [320, 390, 1440]) {
			await page.setViewportSize({ width, height: width <= 390 ? 844 : 900 });
			await expect(summary).toBeVisible();
			await expect
				.poll(() =>
					summary.evaluate((button) => {
						const row = button.closest('li');
						if (!row || button.scrollWidth > button.clientWidth + 1) return false;
						const title = button.getBoundingClientRect();
						const actions = [...row.querySelectorAll('button')].filter((action) => action !== button);
						return (
							actions.length === 2 &&
							actions.every((action) => {
								const box = action.getBoundingClientRect();
								return box.right <= innerWidth && box.left >= 0 && (box.top >= title.bottom || box.left >= title.right);
							})
						);
					}),
				)
				.toBe(true);
			await preview.click();
			const dialog = page.getByRole('dialog', { name: 'Therapievertrag' });
			await expect(dialog.getByRole('figure', { name: /Seite 1 von/ })).toBeVisible();
			await expect(dialog.locator('.sr-only').filter({ hasText: 'Testabschnitt 1' })).toBeAttached();
			const canvas = dialog.locator('canvas');
			expect(
				await canvas.evaluate(
					(node) =>
						node instanceof HTMLCanvasElement &&
						node
							.getContext('2d')!
							.getImageData(0, 0, node.width, node.height)
							.data.some((v, i) => i % 4 === 0 && v < 120),
				),
			).toBeTruthy();
			expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBeTruthy();
			await page.screenshot({ path: test.info().outputPath('signed-preview-' + width + '.png') });
			const zoom = dialog.getByRole('button', { name: 'Vergrösserte Ansicht' });
			await zoom.click();
			expect(await dialog.getByRole('figure').evaluate((el) => el.scrollWidth > el.clientWidth * 2)).toBeTruthy();
			await zoom.click();
			const next = dialog.getByRole('button', { name: 'Nächste Seite' });
			await next.click();
			await expect(dialog.locator('.sr-only').filter({ hasText: 'Winterthur' })).toBeAttached();
			await page.keyboard.press('Escape');
			await expect(dialog).toBeHidden();
			await expect(preview).toBeFocused();
		}
		expect(downloads).toBe(0);
		const saved = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Signiertes PDF herunterladen' }).click();
		expect((await saved).suggestedFilename()).toBe(contract.id + '.pdf');
	},
);

test(
	'a practice saves its media configuration through the browser and real API',
	{ tag: ['@media', '@settings'] },
	async ({ page }) => {
		const email = 'media-settings-' + newId<string>() + '@example.ch';
		const token = await physiotherapyTenant(email, 'Medienpraxis');
		await signInOnDevice(page, email);
		await page.goto('/#/settings/media');
		await page.getByRole('switch', { name: 'Öffentlicher Katalog' }).check();
		await page.getByLabel('Name der Bibliothek').fill('Physio Zuhause');
		await page.getByLabel('Name der Bibliothek').press('Enter');
		await expect(page.getByText('Name der Bibliothek gespeichert')).toBeVisible();
		const result = await api<{ displayName: string; publicCatalog: boolean }>('GET', '/media/physio/settings', {
			token,
		});
		expect(result).toMatchObject({ displayName: 'Physio Zuhause', publicCatalog: true });
	},
);

test(
	'a practice can save an editorial draft from its patient workspace',
	{ tag: ['@media', '@physio'] },
	async ({ page }) => {
		const email = 'media-playlist-' + newId<string>() + '@example.ch';
		const token = await physiotherapyTenant(email, 'Videoredaktion');
		await signInOnDevice(page, email);
		await page.getByRole('link', { name: 'Medien', exact: true }).first().click();
		await page.getByRole('button', { name: 'Neue Playlist' }).click();
		await page.locator('#playlist-title').fill('Synthetische Testfolge');
		await page.getByRole('button', { name: 'Playlist anlegen' }).click();
		await expect(page.getByText('Entwurf gespeichert').first()).toBeVisible();
		const { records } = await api<{ records: { title: string; currentVersionId: string | null }[] }>(
			'GET',
			'/media/physio/editorial',
			{ token },
		);
		expect(records).toContainEqual(
			expect.objectContaining({ title: 'Synthetische Testfolge', currentVersionId: null }),
		);
	},
);
for (const width of [1440, 390]) {
	test.describe('document transport ' + width, () => {
		test.use({
			viewport: { width, height: width === 390 ? 844 : 900 },
			hasTouch: width === 390,
			isMobile: width === 390,
		});
		test(
			'uploads directly and relays a blocked file without losing the original',
			{ tag: ['@documents', '@sync'] },
			async ({ page, openDevice }) => {
				test.skip(!process.env.TEST_VERSIONED_FILES, 'Requires a versioned test bucket');
				test.setTimeout(110000);
				const tap = width === 390;
				const shots = process.env.DOC_SHOTS;
				async function shot(key: string) {
					if (shots) await page.screenshot({ animations: 'disabled', path: `${shots}/${key}-${width}.png` });
					expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
				}
				const email = `transfers-${width}-${Date.now()}@example.ch`;
				await signUpAndOnboard(page, email, 'Dokumente Seeland');
				await page.goto('/#/documents');
				const input = page.locator('input[type=file]').first();
				const panel = page.getByRole('region', { name: 'Upload-Details' });
				const list = page.getByRole('list', { name: 'Dateien' });
				const first = list.getByText('Termin.txt', { exact: true });
				let stop = false,
					successful = 0,
					blocked = 0,
					relayed = 0;
				const bucket = process.env.S3_ENDPOINT ?? 'http://localhost:9000';
				page.on('response', (response) => {
					if (response.url().startsWith(bucket) && response.request().method() === 'PUT' && response.ok()) successful++;
				});
				await page.route(bucket + '/**', async (route) => {
					if (stop) {
						blocked++;
						return route.abort('failed');
					}
					return route.continue();
				});
				page.on('request', (request) => {
					if (
						request.url().endsWith('/sync/write') &&
						JSON.stringify(request.postDataJSON()).includes('data:text/plain;base64,')
					)
						relayed++;
				});
				const text = (name: string, value: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(value) });
				await input.setInputFiles([
					text('Termin.txt', 'Dienstag 10 Uhr'),
					text('Kopie.txt', 'Dienstag 10 Uhr'),
					text('Leer.txt', ''),
					text('Test.exe', 'Fehler'),
					text('Viel.txt', 'A'.repeat(1000001)),
				]);
				await expect(panel).toContainText('1 von 5 gespeichert', { timeout: 25000 });
				await expect(panel).toContainText('Identische Datei');
				await expect(panel).toContainText('Datei ist leer');
				await expect(panel).toContainText('Dateityp');
				await expect(panel).toContainText('grösser als 1 MB');
				await expect(first).toBeVisible();
				expect(successful).toBe(1);
				expect(relayed).toBe(0);
				await shot('group');
				stop = true;
				if (tap) await input.setInputFiles(text('Ersatz.txt', 'Verbindung unterbrochen'));
				else {
					const transfer = await page.evaluateHandle(() => {
						const data = new DataTransfer();
						data.items.add(new File(['Verbindung unterbrochen'], 'Ersatz.txt', { type: 'text/plain' }));
						return data;
					});
					await page.locator('[aria-label="Dateien hier ablegen"]').dispatchEvent('drop', { dataTransfer: transfer });
					await transfer.dispose();
				}
				await expect(panel).toContainText('1 von 1 gespeichert', { timeout: 25000 });
				expect(blocked).toBeGreaterThan(0);
				expect(relayed).toBe(1);
				await page.reload();
				await expect(first).toBeVisible({ timeout: 15000 });
				const second = list.getByText('Ersatz.txt', { exact: true });
				await expect(second).toBeVisible();
				if (tap) await second.tap();
				else await second.dblclick();
				const preview = page.getByRole('dialog', { name: 'Ersatz.txt', exact: true });
				const original = page.getByRole('dialog', { name: 'Termin.txt', exact: true });
				const versions = page.getByRole('dialog', { name: 'Versionen', exact: true });
				const trash = page.getByRole('dialog', { name: 'Papierkorb', exact: true });
				await expect(preview).toContainText('Verbindung unterbrochen');
				// The synced reference can arrive while the preview still shows the local file.
				await expect(preview.getByRole('button', { name: 'Versionen' })).toBeVisible({ timeout: 15000 });
				await shot('preview');
				const download = page.waitForEvent('download');
				await preview.getByRole('button', { name: 'Herunterladen' }).click();
				const saved = await download;
				expect(saved.suggestedFilename()).toBe('Ersatz.txt');
				expect(readFileSync(await saved.path(), 'utf8')).toBe('Verbindung unterbrochen');
				await page.keyboard.press('Escape');
				await expect(preview).toBeHidden();
				if (tap) {
					await first.tap();
					await original.getByRole('button', { name: 'Versionen' }).tap();
				} else {
					await first.click({ button: 'right' });
					await page.getByRole('menuitem', { name: 'Versionen' }).click();
				}
				await versions.getByLabel('Neue Version hochladen').setInputFiles(text('Neu.txt', 'Mittwoch 16 Uhr'));
				await expect(versions.getByRole('listitem')).toHaveCount(2, { timeout: 12000 });
				await shot('versions');
				// Both revisions are 15 bytes. Check the content on first open, not just a size or version count.
				async function reopen(expected: string) {
					// The outgoing preview can still be animating while the versions dialog is open.
					if (tap) await versions.getByRole('button', { name: 'Schliessen', exact: true }).tap();
					else await page.keyboard.press('Escape');
					await expect(versions).toBeHidden();
					if (tap) await first.tap();
					else await first.dblclick();
					await expect(original.getByText(expected, { exact: true })).toBeVisible();
				}
				await reopen('Mittwoch 16 Uhr');
				await original.getByRole('button', { name: 'Versionen' }).click();
				await versions.getByRole('button', { name: 'Wiederherstellen' }).click();
				await expect(versions.getByRole('listitem')).toHaveCount(3);
				await reopen('Dienstag 10 Uhr');
				await shot('restored');
				if (tap) await original.getByRole('button', { name: 'Löschen' }).tap();
				else {
					await page.keyboard.press('Escape');
					await first.click({ button: 'right' });
					await page.getByRole('menuitem', { name: 'Löschen' }).click();
				}
				await expect(first).toHaveCount(0);
				await page.getByRole('button', { name: 'Papierkorb', exact: true }).click();
				await expect(trash).toContainText('Termin.txt', { timeout: 18000 });
				await shot('trash');
				await trash.getByRole('button', { name: 'Datei wiederherstellen' }).click();
				await expect(first).toBeVisible({ timeout: 15000 });
				if (tap) await first.tap();
				else await first.dblclick();
				await expect(original).toContainText('Dienstag 10 Uhr');
				await page.keyboard.press('Escape');
				await page.locator('summary:visible').filter({ hasText: 'Speicher' }).first().click();
				await expect(page.getByText(/von 1 GB belegt/).filter({ visible: true })).toBeVisible();
				await shot('usage');
				// A locally queued file must survive a reload before the API becomes available again.
				let paused = true;
				await page.route('**/documents/*/upload', (route) => (paused ? route.abort('failed') : route.continue()));
				await input.setInputFiles(text('Warteschlange.txt', 'Nach dem Neustart'));
				await expect(panel).toContainText('Unterbrochen', { timeout: 15000 });
				await page.reload();
				await expect(list.getByText('Warteschlange.txt', { exact: true })).toBeVisible({ timeout: 15000 });
				paused = false;
				const laptop = await openDevice(email);
				try {
					await laptop.goto('/#/documents');
					await expect(laptop.getByText('Warteschlange.txt', { exact: true })).toBeVisible({ timeout: 30000 });
				} finally {
					await laptop.context().close();
				}
				// Show a small workspace budget without filling a gigabyte of storage in CI.
				await page.route('**/documents/usage', (route) => route.fulfill({ json: { used: 99, limit: 100 } }));
				const usage = page.waitForResponse('**/documents/usage');
				await page.reload();
				await usage;
				await expect(first).toBeVisible({ timeout: 10000 });
				await input.setInputFiles(text('Zu gross.txt', 'xx'));
				await expect(panel).toContainText('Speicher dieses Arbeitsbereichs ist voll');
				await expect(list.getByText('Zu gross.txt')).toHaveCount(0);
				await shot('quota');
				// Give a separate user read-only access and check the actions in the opened preview.
				const token = (
					await api<{ session: { accessToken: string } }>('POST', '/auth/sign-in', { body: { email, password } })
				).session.accessToken;
				const readerEmail = 'read-' + email;
				const role = await api<{ id: string }>('POST', '/tenant/roles', {
					token,
					body: { id: null, name: 'Dokumente lesen', permissions: ['documents.read'] },
				});
				await api('POST', '/tenant/invitations', { token, body: { email: readerEmail, roleId: role.id } });
				const invitation = /invitation\/([A-Za-z0-9_%-]+)/.exec(await mailFor(readerEmail, /Einladung/))![1];
				await api('POST', `/invitations/${invitation}/accept`, {
					body: { firstName: 'René', lastName: 'Leser', password },
				});
				const reader = await page
					.context()
					.browser()!
					.newContext({ viewport: page.viewportSize(), hasTouch: tap, isMobile: tap });
				try {
					const view = await reader.newPage();
					await signInOnDevice(view, readerEmail);
					await view.goto('/#/documents');
					const row = view.getByRole('list', { name: 'Dateien' }).getByText('Termin.txt', { exact: true });
					await expect(row).toBeVisible({ timeout: 15000 });
					await expect(view.getByRole('button', { name: /Hochladen|Papierkorb/ })).toHaveCount(0);
					if (tap) await row.tap();
					else await row.dblclick();
					const details = view.getByRole('dialog', { name: 'Termin.txt', exact: true });
					await expect(details).toContainText('Dienstag 10 Uhr');
					await expect(details.getByRole('button', { name: 'Löschen' })).toHaveCount(0);
					await details.getByRole('button', { name: 'Versionen' }).click();
					const history = view.getByRole('dialog', { name: 'Versionen', exact: true });
					await expect(history.getByRole('listitem')).toHaveCount(3);
					await expect(history.getByLabel('Neue Version hochladen')).toHaveCount(0);
					await expect(history.getByRole('button', { name: 'Wiederherstellen' })).toHaveCount(0);
				} finally {
					await reader.close();
				}
			},
		);
	});
}
remoteBookingTests({ api, apiUrl, mailpit, codeFor, practice: physiotherapyTenant, signIn: signInOnDevice });

remoteContractTests({
	api,
	apiUrl,
	mailpit,
	codeFor,
	mailFor,
	password,
	practice: physiotherapyTenant,
	signIn: signInOnDevice,
	partyOps,
});

test(
	'a tenant that requires two-factor sign-in opens for a member only after they have set it up',
	{ tag: ['@auth', '@settings', '@sync'] },
	async ({ page }) => {
		const stamp = newId<string>();
		const staffEmail = `mfa-staff-${stamp}@example.ch`;
		const admin = await physiotherapyTenant(`mfa-admin-${stamp}@example.ch`, 'Physio Sicher');
		// A contact that reaches the staff member's device only through sync.
		await api('POST', '/sync/write', {
			token: admin,
			body: { ops: partyOps(newId<string>(), { firstName: 'Sina', lastName: 'Synchron' }) },
		});
		const setup = await api<{ secret: string }>('POST', '/me/two-factor/setup', { token: admin });
		await api('POST', '/me/two-factor/enable', { token: admin, body: { code: totp(setup.secret) } });
		await api('POST', '/tenant/settings', { token: admin, body: { requireTwoFactor: true } });
		const { roles } = await api<{ roles: { id: string; kind: string }[] }>('GET', '/tenant/team', { token: admin });
		await api('POST', '/tenant/invitations', {
			token: admin,
			body: { email: staffEmail, roleId: roles.find((role) => role.kind === 'administrator')!.id },
		});
		const invitation = /invitation\/([A-Za-z0-9_%-]+)/.exec(await mailFor(staffEmail, /Einladung/))![1];
		await api('POST', `/invitations/${invitation}/accept`, { body: { firstName: 'Mia', lastName: 'Neu', password } });

		// She signs in: the setup instead of the workspace, and none of the tenant's data on the device.
		await page.goto('/');
		await page.evaluate(() => localStorage.clear());
		await page.goto('/#/login');
		await page.getByLabel('E-Mail-Adresse').fill(staffEmail);
		await page.getByLabel('Passwort', { exact: true }).fill(password);
		await page.getByRole('button', { name: 'Anmelden' }).click();
		await expect(page.getByRole('heading', { name: 'Zwei-Faktor-Anmeldung einrichten' })).toBeVisible();
		await expect(page.getByText('«Physio Sicher» verlangt von allen', { exact: false })).toBeVisible();
		await page.getByRole('button', { name: 'Jetzt einrichten' }).click();
		const key = (await page.getByText(/^[A-Z2-7]{16,}$/u).textContent())!.trim();
		await page.getByLabel('Code', { exact: true }).fill(totp(key));
		await page.getByRole('button', { name: 'Bestätigen' }).click();
		await expect(page.getByText('Die Zwei-Faktor-Anmeldung ist aktiv.')).toBeVisible();
		await expect(page.getByText('Bewahre diese einmaligen Wiederherstellungscodes sicher auf.')).toBeVisible();
		await page.getByRole('button', { name: 'Weiter zum Arbeitsbereich' }).click();

		// With her factor the tenant admits her: the workspace opens and its data syncs.
		await page.goto('/#/contacts');
		await expect(page.getByRole('link', { name: 'Sina Synchron' })).toBeVisible({ timeout: 20_000 });
	},
);
remoteSyncTests({
	api,
	owner: () => (practiceOwner ??= registerPracticeOwner()),
	partyOps,
	mailFor,
	password,
	submitLogin,
});

test('displays the two phone digits and keeps recovery accessible after denial', { tag: '@auth' }, async ({ page }) => {
	const challengeId = newId(),
		secret = 's'.repeat(43);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.route('**/auth/refresh', (r) => r.fulfill({ status: 401 }));
	await page.route('**/auth/sign-in', (r) =>
		r.fulfill({ json: { status: 'two_factor', challengeId, phone: { number: '07', secret } } }),
	);
	await page.route('**/auth/phone', (r) => {
		expect(r.request().postDataJSON()).toEqual({ challengeId, secret });
		return r.fulfill({ json: { status: 'denied' } });
	});
	await page.goto('/#/login');
	await page.getByLabel('E-Mail-Adresse').fill('phone@example.ch');
	await page.getByLabel('Passwort', { exact: true }).fill(password);
	await page.getByRole('button', { name: 'Anmelden' }).click();
	await expect(page.getByText('07', { exact: true })).toBeVisible();
	expect(page.url()).not.toContain(secret);
	await expect(page.getByText('Anfrage abgelehnt oder abgelaufen.')).toBeVisible();
	await expect(page.getByLabel('Authenticator- oder Notfallcode')).toBeEditable();
	await page.getByRole('button', { name: 'Abbrechen' }).click();
	await expect(page).toHaveURL(/#\/login/);
});

test(
	'pages through team chat and returns to the latest messages on desktop and phone',
	{ tag: '@shell' },
	async ({ page }) => {
		const email = `chat-${newId<string>()}@example.ch`;
		await acceptInvitation(page, await practiceInvitation(email, 'Team Bern'), password);
		const entries = Array.from({ length: 101 }, (_, index) => ({
			id: newId<string>(),
			body: `Mitteilung ${index + 1} · ${'W'.repeat(80)}`,
			recipientId: null,
			appointmentId: null,
			read: true,
			author: 'Elisabeth Muster-Blumenstein',
			authorId: newId<string>(),
			createdAt: new Date().toISOString(),
		}));
		await page.route('**/team/messages*', (route) => {
			const before = new URL(route.request().url()).searchParams.get('beforeId');
			return route.fulfill({ json: before === entries[99].id ? entries.slice(100) : entries.slice(0, 100) });
		});
		await page.goto('/#/notifications');
		await page.getByText('Teamchat', { exact: true }).click();
		for (const width of [1440, 390, 320]) {
			await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
			await expect(page.getByText(entries[0].body)).toBeVisible();
			const older = page.getByRole('button', { name: 'Ältere Nachrichten' });
			await older.click();
			await expect(page.getByText(entries[100].body)).toBeVisible();
			await expect(older).toHaveCount(0);
			const latest = page.getByRole('button', { name: 'Neueste Nachrichten' });
			expect(
				await latest.evaluate(
					(el) =>
						el.getBoundingClientRect().right <= el.closest('details')!.getBoundingClientRect().right &&
						document.documentElement.scrollWidth <= innerWidth,
				),
			).toBe(true);
			await latest.click();
			await expect(page.getByText(entries[0].body)).toBeVisible();
		}
	},
);

test(
	'shows a pending phone until activation on desktop and mobile',
	{ tag: ['@auth', '@settings'] },
	async ({ page }) => {
		const email = `phone-link-${newId<string>()}@example.ch`;
		await acceptInvitation(page, await practiceInvitation(email, 'Praxis Biel'), password);
		let stage = 'idle';
		const phone = { id: newId<string>(), label: 'Android Testgerät', current: false };
		await page.route('**/me/phones', (route) =>
			route.fulfill({
				json: { awaitingConfirmation: stage === 'scanned', devices: stage === 'active' ? [phone] : [], requests: [] },
			}),
		);
		await page.goto('/#/settings/profile');
		const details = page.locator('details').filter({ hasText: 'Geräte und Sicherheit' }).last();
		await details.locator('summary').click();
		await details.getByLabel('Passwort').fill(password);
		await details.getByRole('button', { name: 'Gerät verknüpfen' }).click();
		const qr = details.getByRole('img', { name: 'Gerät verknüpfen' });
		await expect(qr).toBeVisible();
		for (const width of [1440, 390, 320]) {
			await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
			expect(
				await qr.evaluate(
					(el) => el.getBoundingClientRect().right <= el.closest('details')!.getBoundingClientRect().right,
				),
			).toBe(true);
		}
		stage = 'scanned';
		await expect(details.getByRole('status')).toContainText('QR-Code gescannt');
		await expect(qr).toHaveCount(0);
		await expect(details.getByText(phone.label)).toHaveCount(0);
		stage = 'active';
		await expect(details.getByText(phone.label)).toBeVisible();
		await expect(details.getByText(/QR-Code gescannt/)).toHaveCount(0);
	},
);
