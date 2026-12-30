import assert from 'node:assert/strict';
import test from 'node:test';
import { selectUiTests } from './select-ui-tests.mjs';

function matches(paths, tag) {
	return new RegExp(selectUiTests(paths)).test('chromium › example.spec.ts › test @' + tag);
}
test('designer edits select the union of feature tests plus smoke, including with catalog regeneration', () => {
	const paths = [
		'apps/web/src/routes/(app)/planner/[id]/+page.svelte',
		'apps/web/src/lib/components/documents/DocumentPane.svelte',
		'localization/product-catalog.json',
		'packages/i18n-types/src/product-translation-key.generated.ts',
	];
	for (const tag of ['planner', 'documents', 'smoke']) assert.ok(matches(paths, tag));
	for (const tag of ['contacts', 'planner-next', 'media']) assert.ok(!matches(paths, tag));
});

test('documentation or translation-only changes run smoke', () => {
	for (const path of ['docs/plan.md', 'AGENTS.md', 'localization/product-catalog.json']) {
		assert.ok(matches([path], 'smoke'));
		assert.ok(!matches([path], 'planner'));
	}
});

test('shared runtime, CI, browser helpers and unknown features widen to full coverage', () => {
	for (const path of [
		'apps/web/src/lib/session/session.svelte.ts',
		'packages/db/migrations/0012.sql',
		'apps/web/src/lib/sync/connector.ts',
		'packages/ui/src/lib/Button.svelte',
		'apps/api/src/services/permissions.ts',
		'apps/web/test/e2e/remote.spec.ts',
		'apps/web/test/e2e/helpers.ts',
		'.github/workflows/quality.yml',
		'apps/web/src/routes/(app)/new-feature/+page.svelte',
		'pnpm-lock.yaml',
	])
		assert.equal(selectUiTests([path]), '.*', path);
});

test('backend adapters, route settings and feature test files select their owning modules', () => {
	for (const [file, tag] of [
		['apps/api/src/routes/parties.ts', 'contacts'],
		['apps/api/test/integration/media-grants.test.ts', 'media'],
		['apps/api/test/unit/contact-roles.test.ts', 'contacts'],
		['apps/web/test/calendar-zoom.test.ts', 'calendar'],
		['packages/domain/test/folders.test.ts', 'documents'],
		['apps/api/src/services/media/worker.ts', 'media'],
		['apps/web/src/lib/data/finance/invoice-delivery.ts', 'finance'],
		['apps/web/test/e2e/booking-contract.ts', 'contracts'],
		['apps/web/src/routes/(app)/settings/media/+page.svelte', 'media'],
		['apps/web/test/e2e/remote-contracts.ts', 'contracts'],
		['apps/web/src/lib/components/time/TimeDay.svelte', 'time'],
		['packages/domain/src/time/work-time.ts', 'time'],
		['apps/api/test/integration/work-time.test.ts', 'time'],
		['apps/web/test/e2e/time-tracking.spec.ts', 'time'],
		['packages/invoice-xml/src/physio.ts', 'finance'],
		['packages/invoice-xml/src/physio.ts', 'physio'],
		['packages/domain/src/finance/physio-billing.ts', 'physio'],
		['packages/domain/src/finance/physio-billing.ts', 'finance'],
		['packages/domain/src/shared/billing-mode.ts', 'contacts'],
		['packages/domain/src/contacts/party-addresses.ts', 'physio'],
		['packages/domain/src/contacts/party-contactable.ts', 'spitex'],
		['packages/domain/src/contacts/party-contact-points.ts', 'finance'],
		['apps/api/src/services/spitex/report-reminder.ts', 'planner'],
		['packages/domain/src/planner/report-tasks.ts', 'spitex'],
		['apps/api/src/services/messaging/push-delivery.ts', 'settings'],
		['apps/api/src/adapters/push/firebase.ts', 'auth'],
		['packages/domain/src/physio/physio-tariff.ts', 'finance'],
		['packages/domain/src/contacts/merge/entries.ts', 'contacts'],
		['packages/domain/src/calendar/reservation.ts', 'spitex'],
		['packages/domain/src/calendar/assignment-plan.ts', 'spitex'],
		['packages/domain/src/calendar/appointment-mail.ts', 'mail'],
		['packages/domain/src/calendar/appointments.ts', 'booking'],
		['packages/domain/src/booking/catalog.ts', 'booking'],
		['packages/domain/src/booking/patient.ts', 'contacts'],
		['apps/web/src/lib/demo/booking/patient-visits.ts', 'calendar'],
		['packages/domain/src/contracts/signing.ts', 'contracts'],
		['apps/web/test/e2e/physio-billing.spec.ts', 'finance'],
		['packages/domain/src/spitex/care-services.ts', 'spitex'],
		['apps/api/src/services/spitex/care-services.ts', 'spitex'],
		['apps/web/src/lib/features/care/care-months.svelte.ts', 'spitex'],
		['apps/web/test/e2e/care-services.spec.ts', 'spitex'],
		['packages/domain/src/spitex/care-record.ts', 'spitex'],
		['apps/web/src/lib/components/care-record/VitalsCard.svelte', 'spitex'],
		['apps/web/test/e2e/care-record.spec.ts', 'spitex'],
		['apps/web/src/lib/components/insights/InsightsPage.svelte', 'insights'],
		['packages/domain/src/insights/insights.ts', 'insights'],
		['apps/web/test/e2e/insights.spec.ts', 'insights'],
	])
		assert.ok(matches([file], tag), file);
});

test('editing a mixed feature spec exercises that file in addition to affected module tests', () => {
	const pattern = new RegExp(
		selectUiTests([
			'apps/web/test/e2e/office-layout.spec.ts',
			'apps/web/src/lib/components/documents/DocumentPane.svelte',
		]),
	);
	assert.ok(pattern.test('chromium office-layout.spec.ts edit something @finance'));
	assert.ok(pattern.test('chromium workspace.spec.ts edit a folder @documents'));
	assert.ok(pattern.test('chromium remote.spec.ts successful sign in @smoke'));
	assert.ok(!pattern.test('chromium other.spec.ts edit something @finance'));
});

test('editing the layout guard or its probe runs the guard for every module', () => {
	for (const file of ['apps/web/test/e2e/layout-guard.spec.ts', 'apps/web/test/e2e/layout-probe.ts']) {
		const pattern = new RegExp(selectUiTests([file]));
		assert.ok(pattern.test('chromium layout-guard.spec.ts spitex (care) fits at 390px @layout @spitex'));
		assert.ok(pattern.test('chromium remote.spec.ts successful sign in @smoke'));
		assert.ok(!pattern.test('chromium care-layout.spec.ts something @spitex'));
	}
});

test('a settings change runs the layout guard cases for settings', () => {
	const pattern = new RegExp(selectUiTests(['apps/web/src/routes/(app)/settings/tariffs/+page.svelte']));
	assert.ok(pattern.test('chromium layout-guard.spec.ts settings (admin) fits at 390px @layout @settings'));
});

test('split API domains select all screens that use them', () => {
	for (const [file, tags] of [
		['routes/account/team.ts', ['auth', 'settings']],
		['services/tenancy/invitations.ts', ['auth', 'settings']],
		['services/documents/settings.ts', ['documents', 'settings']],
		['services/finance/physio-billing.ts', ['physio', 'finance']],
		['services/finance/visit-billing.ts', ['spitex', 'finance']],
		['services/appointments/changes.ts', ['mail', 'calendar', 'settings', 'booking', 'spitex']],
		['adapters/finance/invoice-pdf.ts', ['finance', 'physio', 'documents']],
		['services/finance/invoice-print.ts', ['finance', 'physio', 'documents']],
		['services/ports/contract-pdf.ts', ['contracts', 'booking', 'physio', 'documents']],
		['adapters/contracts/pdf.ts', ['contracts', 'booking', 'physio', 'documents']],
		['services/contracts/certificate.ts', ['contracts', 'booking', 'physio', 'documents']],
		['services/spitex/order-target.ts', ['spitex', 'shell']],
		['services/booking/contract.ts', ['booking', 'contracts']],
		['services/booking/patient-contacts.ts', ['booking', 'contacts', 'physio', 'calendar']],
		['services/ports/media-payments.ts', ['media']],
		['services/mail/domain-settings.ts', ['mail', 'settings']],
		['services/mail/sender-settings.ts', ['mail', 'settings']],
		['adapters/mail/dkim.ts', ['mail', 'settings']],
		['services/delivery/filing.ts', ['mail', 'contacts', 'documents', 'finance']],
		['composition/inbound.ts', ['mail', 'contacts', 'documents', 'finance']],
	]) {
		const paths = ['apps/api/src/' + file];
		for (const tag of tags) assert.ok(matches(paths, tag), file + ' ' + tag);
		assert.equal(matches(paths, 'planner'), false);
	}
	assert.equal(selectUiTests(['apps/api/src/services/sync/policies.ts']), '.*');
});

test('browser adapters cover the same user paths in demo and API builds', () => {
	for (const side of ['demo', 'data']) {
		for (const [file, tags] of [
			['account/profile.ts', ['auth', 'settings']],
			['documents/storage.ts', ['documents']],
			['finance/physio-billing.ts', ['finance', 'physio']],
			['booking/admin.ts', ['booking', 'settings']],
			['media/settings.ts', ['media', 'settings']],
			['mail/settings.ts', ['mail', 'settings']],
			['spitex/reserve.ts', ['spitex']],
			['parties/merge.ts', ['contacts']],
			['time/vacations.ts', ['time']],
			['record-access.ts', ['physio', 'spitex']],
		]) {
			const paths = ['apps/web/src/lib/' + side + '/' + file];
			for (const tag of tags) assert.ok(matches(paths, tag), file + ' ' + tag);
			assert.ok(!matches(paths, 'planner'), file);
		}
	}
	assert.ok(matches(['apps/web/src/lib/data/messaging/team-messages.ts'], 'shell'));
	assert.equal(selectUiTests(['apps/web/src/lib/demo/seed/practice.ts']), '.*');
	assert.equal(selectUiTests(['apps/web/src/lib/data/database.ts']), '.*');
});

test('public adapters and cross-module views select each of their consumers', () => {
	for (const [file, tags] of [
		['composition/booking.ts', ['booking']],
		['composition/contracts.ts', ['contracts']],
		['composition/media/orders.ts', ['media']],
		['components/calendar/VisitReserveDialog.svelte', ['calendar', 'spitex']],
		['components/contacts/NewsletterCard.svelte', ['contacts', 'mail']],
		['features/contacts/care-fields.ts', ['contacts', 'physio', 'spitex']],
		['features/contacts/contact-writes.ts', ['contacts', 'physio', 'spitex']],
		['features/contacts/contact-fields.ts', ['contacts', 'physio', 'spitex']],
		['features/contacts/main-entry.ts', ['contacts', 'physio', 'spitex']],
		['features/address/address-field.ts', ['contacts', 'physio', 'settings', 'spitex']],
		['data/parties/entry-changes.ts', ['contacts', 'physio', 'spitex']],
		['data/parties/primary-entry.ts', ['contacts', 'physio', 'spitex']],
	]) {
		const paths = ['apps/web/src/lib/' + file];
		for (const tag of tags) assert.ok(matches(paths, tag), file + ' ' + tag);
		assert.ok(!matches(paths, 'planner'), file);
	}
	assert.equal(selectUiTests(['apps/web/src/lib/composition/workspace.ts']), '.*');
	assert.equal(selectUiTests(['apps/web/src/lib/components/common/ModuleGate.svelte']), '.*');
});

test('selects every consumer of shared editing, PDF and scheduling code', () => {
	for (const [tags, paths] of [
		[
			['calendar', 'spitex'],
			[
				'packages/domain/src/calendar/layout.ts',
				'apps/web/src/lib/features/calendar/grid-resize.svelte.ts',
				'apps/web/src/lib/components/calendar/GridBlock.svelte',
				'apps/web/src/lib/components/calendar/TimeGrid.svelte',
				'apps/web/test/time-grid.test.ts',
			],
		],
		[['calendar', 'planner'], ['apps/web/src/lib/components/common/board/board-drag.svelte.ts']],
		[
			['documents', 'mail'],
			[
				'apps/web/src/lib/components/list/ListMenuItems.svelte',
				'apps/web/src/lib/features/list/list-actions.ts',
				'apps/web/test/list.test.ts',
			],
		],
		[['booking', 'media'], ['apps/web/src/lib/demo/record-store.ts']],
		[
			['media'],
			[
				'apps/web/src/lib/platform/demo-video.ts',
				'apps/web/src/lib/platform/video-playback.ts',
				'apps/web/test/demo-video.test.ts',
			],
		],
		[['booking', 'calendar', 'spitex'], ['apps/api/src/services/appointments/occupied.ts']],
		[
			['calendar', 'spitex', 'time'],
			[
				'packages/domain/src/spitex/duty-week.ts',
				'packages/domain/test/duty-week.test.ts',
				'packages/domain/src/spitex/spitex-capacity.ts',
				'apps/api/src/services/spitex/planning-access.ts',
				'apps/api/src/services/spitex/staff-availability.ts',
				'apps/web/src/lib/demo/spitex/duty-week.ts',
				'apps/web/src/lib/features/spitex/plan-access.ts',
				'apps/web/test/mock-spitex-planning.test.ts',
			],
		],

		[
			['contacts', 'physio', 'spitex'],
			[
				'apps/web/src/lib/data/parties/role-changes.ts',
				'apps/web/src/lib/data/contact-write.ts',
				'apps/web/src/lib/demo/parties/entries.ts',
				'apps/web/src/lib/features/contacts/contact-form.svelte.ts',
			],
		],
		[
			['contacts', 'mail', 'settings'],
			[
				'packages/domain/src/contacts/contact-labels.ts',
				'packages/domain/src/mail/audience-labels.ts',
				'apps/web/src/lib/demo/newsletter/targeting.ts',
				'apps/web/src/lib/demo/parties/labels.ts',
				'apps/api/src/services/sync/labels.ts',
			],
		],
		[['contracts', 'media'], ['packages/domain/src/shared/canonical-json.ts']],
		[['documents'], ['apps/web/src/lib/sync/folder-removal.ts']],
		[
			['finance', 'documents', 'sync'],
			[
				'apps/web/src/lib/data/finance/expense-receipt.ts',
				'apps/web/test/e2e/expense-receipt.spec.ts',
				'apps/web/test/expense.test.ts',
			],
		],
		[
			['mail', 'settings'],
			[
				'packages/domain/src/mail/mail-domains.ts',
				'apps/web/src/lib/demo/mail/keys.ts',
				'apps/web/src/lib/demo/mail/sender-settings.ts',
				'apps/web/src/lib/features/settings/mail.svelte.ts',
			],
		],
		[
			['mail', 'settings', 'calendar'],
			[
				'apps/web/src/lib/demo/mail/appointment-settings.ts',
				'apps/web/src/lib/features/settings/appointment-mail.svelte.ts',
			],
		],
		[['finance', 'mail'], ['packages/domain/src/mail/mail.ts']],
		[
			['finance', 'physio', 'spitex'],
			['packages/pdf/src/report.ts', 'packages/pdf/src/report-table.ts', 'packages/pdf/src/text-lines.ts'],
		],
		[
			['contracts', 'finance', 'physio', 'spitex'],
			[
				'apps/web/src/lib/data/pdf/fonts.ts',
				'packages/pdf/src/node-fonts.ts',
				'packages/pdf/src/embed.ts',
				'packages/pdf/assets/LiberationSans-Bold.ttf',
			],
		],
		[['booking', 'settings'], ['apps/web/src/lib/demo/booking/admin-configuration.ts']],
		[['finance', 'physio'], ['packages/domain/src/finance/physio-context.ts']],
	]) {
		for (const path of paths) {
			assert.notEqual(selectUiTests([path]), '.*', path);
			for (const tag of [...tags, 'smoke']) assert.ok(matches([path], tag), path + ' ' + tag);
		}
	}
});

test('runs the screens consuming recipient and administration ports', () => {
	for (const [file, tags] of [
		['data/http/recipient.ts', ['auth', 'documents', 'finance', 'mail']],
		['data/newsletter/remote.ts', ['contacts', 'mail', 'settings']],
		['demo/newsletter/consents.ts', ['contacts', 'mail', 'settings']],
		['demo/newsletter/tokens.ts', ['mail', 'settings']],
		['demo/documents/shared-files.ts', ['documents']],
	]) {
		const path = 'apps/web/src/lib/' + file;
		assert.notEqual(selectUiTests([path]), '.*');
		for (const tag of tags) assert.ok(matches([path], tag), path + ' ' + tag);
	}
});

test('classifies E2E filenames without the spec suffix and includes the edited spec', () => {
	for (const [file, tags] of [
		['physio-contracts', ['physio', 'contracts']],
		['physio-billing', ['finance', 'physio', 'settings']],
		['email-links', ['auth', 'mail']],
		['password-visibility', ['auth']],
	]) {
		const path = 'apps/web/test/e2e/' + file + '.spec.ts';
		const expression = selectUiTests([path]);
		assert.notEqual(expression, '.*', file);
		for (const tag of tags) assert.ok(matches([path], tag), file + ' ' + tag);
		assert.match('chromium › ' + file + '.spec.ts › additional flow @layout', new RegExp(expression));
	}
});

test('an edited test group selects its own Playwright entry point and the smoke tests', () => {
	for (const spec of ['workspace', 'remote', 'mobile', 'office-layout']) {
		const paths = [`apps/web/test/e2e/${spec}/contacts.ts`];
		const pattern = new RegExp(selectUiTests(paths));
		assert.ok(pattern.test(`chromium › ${spec}.spec.ts › a new test @contacts`));
		assert.ok(matches(paths, 'smoke'));
		assert.equal(matches(paths, 'contacts'), false);
	}
	assert.equal(selectUiTests(['apps/web/test/e2e/unknown/file.ts']), '.*');
});
