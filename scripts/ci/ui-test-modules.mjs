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
	/^apps\/web\/src\/lib\/(?:features|components|data|demo|composition)\/([^/]+)/,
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

// Exceptions precede the domain inferred from the directory. Each row groups
// related sources and their consumers. Shared infrastructure stays unclassified.
const owners = [
	[
		/^apps\/web\/(?:src\/lib\/platform\/(?:demo-video|video-playback|media-cover)\.ts|test\/demo-video\.test\.ts)$/,
		['media'],
	],
	[/^apps\/api\/src\/services\/appointments\/occupied\.ts$/, ['booking', 'calendar', 'spitex']],
	[
		/^(?:packages\/domain\/src|apps\/api\/src\/services|apps\/web\/src\/lib\/(?:demo|features))\/spitex\/(?:spitex-capacity|planning-access|plan-access|staff-availability|planning-team|duty-week|work-windows)\.ts$/,
		['calendar', 'spitex', 'time'],
	],
	[/^apps\/web\/test\/(?:mock-spitex-planning|duty-week)\.test\.ts$/, ['calendar', 'spitex', 'time']],
	[/^packages\/domain\/test\/duty-week\.test\.ts$/, ['calendar', 'spitex', 'time']],

	[/^apps\/collab\//, ['collab']],
	[
		/^apps\/api\/src\/(?:services\/(?:messaging\/push(?:-delivery)?|ports\/push)\.ts|adapters\/push\/)/,
		['auth', 'settings', 'shell'],
	],
	[/^apps\/(?:web\/src\/lib\/(?:data|demo)|api\/src\/services)\/messaging\//, ['shell']],
	[/^apps\/web\/src\/lib\/(?:data|demo)\/account\/(?:storage|storage-settings)\.ts$/, ['documents', 'settings']],
	[/^apps\/web\/src\/lib\/(?:data|demo)\/account(?:\.ts|\/)/, ['auth', 'settings']],
	[/^apps\/web\/src\/lib\/(?:data|demo)\/finance\/physio-billing\.ts$/, ['finance', 'physio']],
	[
		/^apps\/web\/src\/lib\/(?:data|demo)\/(?:booking\/agreement|contracts\/booking-templates)\.ts$/,
		['booking', 'contracts'],
	],
	[/^apps\/web\/src\/lib\/(?:data|demo)\/booking\/admin(?:-[a-z-]+)?\.ts$/, ['booking', 'settings']],
	[/^apps\/web\/src\/lib\/(?:data|demo)\/media\/settings\.ts$/, ['media', 'settings']],
	[
		/^apps\/web\/src\/lib\/(?:features\/settings\/appointment-mail\.svelte|demo\/mail\/appointment-settings)\.ts$/,
		['mail', 'settings', 'calendar'],
	],
	[
		/^apps\/web\/src\/lib\/(?:features\/settings\/mail\.svelte|demo\/mail\/(?:administration|keys|(?:sender|domain)-settings))\.ts$/,
		['mail', 'settings'],
	],
	[/^apps\/web\/test\/mail-(?:forms|settings)\.test\.ts$/, ['mail', 'settings']],
	[
		/^apps\/web\/(?:src\/lib\/data\/finance\/expense-receipt|test\/expense\.test)\.ts$/,
		['finance', 'documents', 'sync'],
	],
	[/^apps\/web\/src\/lib\/(?:data|demo)\/(?:mail\/settings|newsletter\/(?:forms|tokens))\.ts$/, ['mail', 'settings']],
	[/^apps\/web\/src\/lib\/data\/newsletter\/(?:remote|repositories)\.ts$/, ['contacts', 'mail', 'settings']],
	[/^apps\/web\/src\/lib\/demo\/newsletter\/(?:consents|audience)\.ts$/, ['contacts', 'mail', 'settings']],
	[/^apps\/web\/src\/lib\/data\/http\/recipient\.ts$/, ['auth', 'documents', 'finance', 'mail']],
	[/^apps\/web\/src\/lib\/(?:data|demo)\/calendar\/rules\.ts$/, ['calendar', 'spitex', 'physio']],
	[/^apps\/web\/src\/lib\/(?:data|demo)\/record-access\.ts$/, ['physio', 'spitex']],
	[/^apps\/web\/src\/lib\/demo\/record-store\.ts$/, ['booking', 'media']],
	[/^apps\/web\/src\/lib\/sync\/folder-removal\.ts$/, ['documents']],
	[/^apps\/web\/src\/lib\/data\/pdf\/fonts\.ts$/, ['contracts', 'finance', 'physio', 'spitex']],
	[/^apps\/web\/src\/lib\/data\/pdf\/report\.ts$/, ['physio', 'spitex']],
	[
		/^apps\/web\/src\/lib\/features\/contacts\/(?:care-fields|contact-fields|contact-writes|main-entry)\.ts$/,
		['contacts', 'physio', 'spitex'],
	],
	[
		/^apps\/web\/src\/lib\/(?:data\/(?:contact-write|collections\/party-access|parties\/(?:edit|entry-changes|primary-entry|role-changes))|demo\/parties\/(?:rules|entries|removal|roles)|features\/contacts\/contact-form\.svelte)\.ts$/,
		['contacts', 'physio', 'spitex'],
	],
	[
		/^(?:packages\/domain\/src\/(?:contacts\/contact-labels|mail\/audience-labels)|apps\/api\/src\/services\/(?:sync\/labels|parties\/label-options)|apps\/web\/src\/lib\/demo\/(?:parties\/labels|newsletter\/targeting))\.ts$/,
		['contacts', 'mail', 'settings'],
	],
	[/^apps\/web\/src\/lib\/features\/address\/address-field\.ts$/, ['contacts', 'physio', 'settings', 'spitex']],
	[/^apps\/web\/src\/lib\/components\/contacts\/NewsletterCard\.svelte$/, ['contacts', 'mail']],
	[
		/^apps\/web\/src\/lib\/components\/calendar\/(?:GridBlock|GridTrack|GridColumnLabel|TimeGrid|AppointmentPeek|VisitReserveDialog)\.svelte$/,
		['calendar', 'spitex'],
	],
	[
		/^apps\/web\/src\/lib\/features\/calendar\/(?:grid-[a-z-]+|time-grid|zoom|week-groups|axis|press)(?:\.svelte)?\.ts$/,
		['calendar', 'spitex'],
	],
	[/^apps\/web\/test\/time-grid\.test\.ts$/, ['calendar', 'spitex']],
	[/^apps\/web\/src\/lib\/components\/common\/board\//, ['calendar', 'planner']],
	[/^apps\/web\/(?:src\/lib\/(?:features|components)\/list\/|test\/list\.test\.ts$)/, ['documents', 'mail']],
	[/^apps\/web\/src\/lib\/demo\/tasks\/rules\.ts$/, ['planner', 'spitex']],

	[/^packages\/domain\/src\/(?:finance\/physio-(?:billing|context)|physio\/physio-tariff)\.ts$/, ['finance', 'physio']],
	[
		/^packages\/domain\/src\/(?:contacts\/party-(?:addresses|contact-points|contactable)|shared\/billing-mode)\.ts$/,
		['contacts', 'finance', 'physio', 'spitex'],
	],
	[/^packages\/domain\/src\/shared\/canonical-json\.ts$/, ['contracts', 'media']],
	[/^packages\/domain\/src\/calendar\/(?:reservation|scheduling|assignment-plan|layout)\.ts$/, ['calendar', 'spitex']],
	[/^packages\/domain\/src\/calendar\/appointment-mail\.ts$/, ['calendar', 'mail', 'settings']],
	[/^packages\/domain\/src\/calendar\/appointments\.ts$/, ['booking', 'calendar', 'physio', 'spitex']],
	[/^packages\/domain\/src\/mail\/mail\.ts$/, ['finance', 'mail']],
	[/^packages\/domain\/src\/access\/phone-pairing\.ts$/, ['auth', 'settings']],
	[/^packages\/domain\/src\/planner\/report-tasks\.ts$/, ['planner', 'spitex']],
	[/^packages\/contract-pdf\//, ['contracts', 'physio', 'booking']],
	[
		/^packages\/pdf\/(?:assets\/|src\/(?:assets|node-fonts|embed|units)\.ts$)/,
		['contracts', 'finance', 'physio', 'spitex'],
	],
	[/^packages\/pdf\/src\/(?:report(?:-[a-z]+)?|text-lines)\.ts$/, ['finance', 'physio', 'spitex']],
	[/^packages\/invoice-pdf\/assets\//, ['finance', 'physio']],
	[/^packages\/invoice-pdf\//, ['finance']],
	[/^packages\/invoice-xml\//, ['finance', 'physio']],
	[/^packages\/mail-layout\//, ['mail', 'auth', 'booking']],

	[/^apps\/api\/src\/(?:services\/tenancy|routes\/account)\//, ['auth', 'settings']],
	[/^apps\/api\/src\/services\/documents\/settings\.ts$/, ['documents', 'settings']],
	[/^apps\/api\/src\/services\/finance\/physio-billing\.ts$/, ['finance', 'physio']],
	[
		/^apps\/api\/src\/(?:adapters\/finance\/invoice-pdf|services\/ports\/invoice-pdf|services\/finance\/invoice-(?:print|archive))\.ts$/,
		['finance', 'physio', 'documents'],
	],
	[
		/^apps\/api\/src\/(?:adapters\/contracts\/pdf|services\/ports\/contract-pdf|services\/contracts\/(?:sealing|workflow|certificate|practice-signature|issue-document))\.ts$/,
		['contracts', 'booking', 'physio', 'documents'],
	],
	[/^apps\/api\/src\/services\/spitex\/order-(?:notices|review|reminders|target)\.ts$/, ['shell', 'spitex']],
	[/^apps\/api\/src\/services\/finance\/visit-billing\.ts$/, ['finance', 'spitex']],
	[/^apps\/api\/src\/services\/spitex\/report-(?:tasks|reminder|need)\.ts$/, ['planner', 'spitex']],
	[/^apps\/api\/src\/services\/appointments\//, ['booking', 'calendar', 'mail', 'settings', 'spitex']],
	[/^apps\/api\/src\/services\/ports\/media-payments\.ts$/, ['media']],
	[/^apps\/api\/src\/services\/booking\/(?:default-)?contract\.ts$/, ['booking', 'contracts']],
	[
		/^(?:packages\/domain\/src|apps\/api\/src\/services|apps\/web\/src\/lib\/demo)\/booking\/patient(?:-contacts|-visits)?\.ts$/,
		['booking', 'calendar', 'contacts', 'physio'],
	],
	[
		/^apps\/api\/src\/(?:services\/mail\/(?:settings|settings-access|domains|(?:sender|domain)-settings)|adapters\/mail\/dkim)\.ts$/,
		['mail', 'settings'],
	],
	[
		/^apps\/api\/src\/(?:services\/delivery\/(?:inbound|routing|filing(?:-attachments|-contact)?|bounce)|services\/ports\/inbound|adapters\/mail\/(?:mime|mailpit|imap)|composition\/inbound)\.ts$/,
		['mail', 'contacts', 'documents', 'finance'],
	],
	[/^packages\/domain\/src\/mail\/mail-domains\.ts$/, ['mail', 'settings']],
];

const testOwners = new Map([
	['expense-receipt', ['finance', 'documents', 'sync']],
	['remote-planner', ['planner', 'calendar']],
	['physio-contracts', ['physio', 'contracts']],
	['physio-billing', ['physio', 'finance', 'settings']],
	['booking-contract', ['booking', 'contracts']],
	['password-visibility', ['auth']],
	['email-links', ['auth', 'mail']],
	['remote-booking', ['booking']],
	['remote-contracts', ['contracts']],
]);

export function modulesForPath(path) {
	if (/^(?:docs\/|apps\/(?:mobile|desktop)\/)/.test(path) || path.endsWith('.md')) return [];
	if (
		path === 'localization/product-catalog.json' ||
		path === 'packages/i18n-types/src/product-translation-key.generated.ts'
	)
		return [];
	for (const [pattern, tags] of owners) if (pattern.test(path)) return tags;

	const testFile = /^apps\/web\/test\/e2e\/([^/]+?)\.(?:spec\.)?ts$/.exec(path)?.[1];
	if (testFile) {
		const tags = testOwners.get(testFile);
		if (tags) return tags;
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
