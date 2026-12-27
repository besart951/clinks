import { expect, test } from '@playwright/test';
import { failOnCspViolations } from './csp-guard.ts';

failOnCspViolations();

test('loads sign-in without allowing JavaScript string evaluation', { tag: ['@auth', '@shell'] }, async ({ page }) => {
	await page.goto('/#/login');
	await expect(page.getByRole('button', { name: 'Anmelden', exact: true })).toBeVisible();
	const policy = await page.locator('meta[http-equiv="content-security-policy"]').getAttribute('content');
	const scripts = policy
		?.split(';')
		.map((directive) => directive.trim().split(/\s+/))
		.find(([name]) => name === 'script-src');
	expect(scripts).toContain("'self'");
	expect(scripts).not.toContain("'unsafe-eval'");
});
