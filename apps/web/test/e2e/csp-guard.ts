import { expect, test, type Page } from '@playwright/test';

// Supplied to each document by Playwright before the application starts.
declare function reportCspViolation(directive: string): Promise<void>;

/** The build ships a Content Security Policy; anything it blocks fails the test. */
export function failOnCspViolations() {
	const blocked = new WeakMap<Page, string[]>();
	test.beforeEach(async ({ page }) => {
		const messages: string[] = [];
		blocked.set(page, messages);
		// Browsers can report a caught violation without logging a matching console message.
		await page.exposeFunction('reportCspViolation', (directive: string) => {
			messages.push(directive);
		});
		await page.addInitScript(() => {
			document.addEventListener('securitypolicyviolation', (event) => {
				void reportCspViolation(event.effectiveDirective);
			});
		});
		page.on('console', (message) => {
			if (/Content Security Policy/i.test(message.text())) messages.push(message.text());
		});
	});
	test.afterEach(({ page }) => {
		expect(blocked.get(page)).toEqual([]);
	});
}
