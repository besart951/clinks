import { defineConfig } from '@playwright/test';

export default defineConfig({
	use: {
		channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome',
		offline: true,
		locale: 'de-CH',
		timezoneId: 'Europe/Zurich',
	},
});
