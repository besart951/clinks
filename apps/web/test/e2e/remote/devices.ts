import { signInOnDevice } from '../remote-access.ts';
import { test as base, type BrowserContext, type Page } from '@playwright/test';

// A signed-in secondary device keeps syncing beyond its test unless its context is closed.
export const test = base.extend<{ openDevice: (email?: string) => Promise<Page> }>({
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
