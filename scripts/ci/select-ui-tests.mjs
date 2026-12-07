import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Names are Playwright tags. Aliases express the same feature in routes, data adapters and API services.
const featureNames = {
	auth: [
		'auth',
		'login',
		'signup',
		'forgot-password',
		'reset-password',
		'two-factor',
		'verify-email',
		'onboarding',
		'invitation',
	],
	booking: ['booking', 'book', 'public-booking', 'availability'],
	calendar: ['calendar', 'ics', 'scheduling'],
	collab: ['collaboration'],
	contacts: ['contacts', 'contact', 'party', 'parties', 'employment'],
	contracts: ['contracts', 'contract', 'sign-complete', 'guest-contracts', 'contract-sign'],
	documents: ['documents', 'document', 'files', 'folders', 'shares', 'share'],
	insights: ['insights', 'billing-rates'],
	finance: ['finance', 'invoice', 'invoices', 'invoicing', 'bank-imports', 'camt', 'qr-bill'],
	mail: ['mail', 'newsletter', 'campaigns', 'unsubscribe'],
	media: ['media', 'library', 'personal-programs'],
	physio: ['physio'],
	planner: ['planner'],
	settings: ['settings', 'admin', 'team', 'billing'],
	shell: ['dashboard', 'help', 'notifications', 'activity'],
	spitex: ['spitex', 'visits', 'visit-needs', 'care'],
	time: ['time', 'work-time', 'time-tracking'],
};

// Narrow feature ownership only where the directory has a defined role. A new shared helper,
// database migration or lockfile falls through to the full suite instead of silently losing coverage.
const featurePaths = [
	/^apps\/web\/src\/routes\/(?:\(app\)\/)?([^/]+)/,
	/^apps\/web\/src\/lib\/(?:features|components|data|demo)\/([^/]+)/,
	/^apps\/api\/src\/(?:routes|services)\/([^/]+)/,
	/^packages\/domain\/(?:src|test)\/([^/]+)/,
	/^apps\/api\/test\/(?:unit|integration)\/([^/]+)/,
	/^apps\/web\/test\/([^/]+\.test\.ts)$/,
];
function moduleFor(name) {
	const stem = name.split('.')[0];
	return Object.entries(featureNames).find(([, aliases]) =>
		aliases.some((alias) => stem === alias || stem.startsWith(alias + '-')),
	)?.[0];
}

function modulesForPath(path) {
	if (/^(?:docs\/|apps\/(?:mobile|desktop)\/)/.test(path) || path.endsWith('.md')) return [];
	if (
		path === 'localization/product-catalog.json' ||
		path === 'packages/i18n-types/src/product-translation-key.generated.ts'
	)
		return [];
	if (path.startsWith('apps/collab/')) return ['collab'];
	if (path.startsWith('packages/contract-pdf/')) return ['contracts', 'physio'];
	if (path.startsWith('packages/invoice-pdf/')) return ['finance'];
	if (path.startsWith('packages/invoice-xml/')) return ['finance', 'physio'];
	if (path.startsWith('packages/mail-layout/')) return ['mail', 'auth', 'booking'];

	const testFile = /^apps\/web\/test\/e2e\/([^/]+)\.(?:spec\.)?ts$/.exec(path)?.[1];
	if (testFile) {
		if (testFile === 'physio-contracts') return ['physio', 'contracts'];
		if (testFile === 'physio-billing.spec') return ['physio', 'finance'];
		if (testFile === 'booking-contract') return ['booking', 'contracts'];
		if (testFile === 'password-visibility' || testFile === 'email-links') return ['auth'];
		if (testFile === 'remote-booking') return ['booking'];
		if (testFile === 'remote-contracts') return ['contracts'];
		const module = moduleFor(testFile);
		return module ? [module] : null;
	}

	// These settings live alongside other settings but exercise their feature as well.
	const settingsArea = /^apps\/web\/src\/routes\/\(app\)\/settings\/(booking|mail|media)\//.exec(path)?.[1];
	if (settingsArea) return ['settings', settingsArea];
	const settingsPanel = /^apps\/web\/src\/lib\/components\/settings\/(Media|Mail|AppointmentMail|Storage)/.exec(
		path,
	)?.[1];
	if (settingsPanel)
		return [
			'settings',
			{ Media: 'media', Mail: 'mail', AppointmentMail: 'calendar', Storage: 'documents' }[settingsPanel],
		];
	for (const pattern of featurePaths) {
		const name = pattern.exec(path)?.[1];
		if (name) {
			const module = moduleFor(name);
			return module ? [module] : null;
		}
	}
	return null;
}

export function selectUiTests(paths) {
	const tags = new Set(['smoke']);
	const specs = new Set();
	for (const path of paths) {
		// Mixed specs contain several modules. Editing one includes every case in that file;
		// shared fixtures and the remote registration entry point can affect other files.
		const mixedSpec =
			/^apps\/web\/test\/e2e\/(care-layout|office-layout|mobile|workspace|layout-guard)\.spec\.ts$/.exec(path);
		if (mixedSpec) {
			specs.add(mixedSpec[1] + '\\.spec\\.ts');
			continue;
		}
		// The layout probe is only used by the layout guard, which visits every module.
		if (path === 'apps/web/test/e2e/layout-probe.ts') {
			specs.add('layout-guard\\.spec\\.ts');
			continue;
		}
		const modules = modulesForPath(path);
		if (!modules) return '.*';
		for (const name of modules) tags.add(name);
	}
	return ['@(?:' + [...tags].sort().join('|') + ')(?=\\s|$)', ...[...specs].sort()].join('|');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const [base, head] = process.argv.slice(2);
	if (![base, head].every((rev) => /^[0-9a-f]{40}$/.test(rev))) throw new Error('Expected base and head commit SHAs');
	const files = execFileSync('git', ['diff', '--name-only', '-z', '--no-renames', base + '...' + head, '--'], {
		encoding: 'utf8',
	});
	console.log(selectUiTests(files.split('\0').filter(Boolean)));
}
