import { clearRateLimits } from '@clinks/db/testing';
import { expect, type Page } from '@playwright/test';
import { newId } from '@clinks/domain/ids';
import { api, codeFor } from './remote-http.ts';

export const password = 'correct-horse-battery';

// These redirects include real API round trips. Keep the same budget as sign-out,
// scoped to authentication, without retrying writes or changing the overall test limit.
const expectAuth = expect.configure({ timeout: 15_000 });

/** Each caller starts in a fresh Playwright context. Boot the signed-out app once. */
export async function signUpAndOnboard(page: Page, email: string, tenant: string) {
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

export async function submitLogin(page: Page, email: string) {
	await page.goto('/#/login');
	await page.getByLabel('E-Mail-Adresse').fill(email);
	await page.getByLabel('Passwort', { exact: true }).fill(password);
	await page.getByRole('button', { name: 'Anmelden' }).click();
}

export async function signInOnDevice(page: Page, email: string) {
	await submitLogin(page, email);
	await expectAuth(page).toHaveURL(/#\/dashboard/);
}

export async function registerPracticeOwner(email = `practice-owner-${newId<string>()}@example.ch`) {
	const signUp = await api<{ verificationId: string }>('POST', '/auth/sign-up', {
		body: { firstName: 'Praxis', lastName: 'Einrichtung', email, password },
	});
	const verified = await api<{ accessToken: string }>('POST', '/auth/verify-email', {
		body: { verificationId: signUp.verificationId, code: await codeFor(email) },
	});
	return verified.accessToken;
}

export async function provisionWorkspace(name: string, module: 'planner' | 'finance') {
	await clearRateLimits();
	const email = `tests-${newId<string>()}@example.ch`;
	const owner = await registerPracticeOwner(email);
	const { tenantId } = await api<{ tenantId: string }>('POST', '/tenants', {
		token: owner,
		body: { name, industry: 'physio', modules: ['physio', module] },
	});
	const { accessToken: token } = await api<{ accessToken: string }>('POST', '/me/tenant', {
		token: owner,
		body: { tenantId },
	});
	return { token, email };
}
