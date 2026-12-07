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
		['apps/web/src/lib/data/invoice-delivery.ts', 'finance'],
		['apps/web/test/e2e/booking-contract.ts', 'contracts'],
		['apps/web/src/routes/(app)/settings/media/+page.svelte', 'media'],
		['apps/web/test/e2e/remote-contracts.ts', 'contracts'],
		['apps/web/src/lib/components/time/TimeDay.svelte', 'time'],
		['packages/domain/src/work-time.ts', 'time'],
		['apps/api/test/integration/work-time.test.ts', 'time'],
		['apps/web/test/e2e/time-tracking.spec.ts', 'time'],
		['packages/invoice-xml/src/physio.ts', 'finance'],
		['packages/invoice-xml/src/physio.ts', 'physio'],
		['packages/domain/src/physio-billing.ts', 'physio'],
		['apps/web/test/e2e/physio-billing.spec.ts', 'finance'],
		['packages/domain/src/care-services.ts', 'spitex'],
		['apps/api/src/services/care-services.ts', 'spitex'],
		['apps/web/src/lib/features/care/care-services.svelte.ts', 'spitex'],
		['apps/web/test/e2e/care-services.spec.ts', 'spitex'],
		['packages/domain/src/care-record.ts', 'spitex'],
		['apps/web/src/lib/components/care-record/VitalsCard.svelte', 'spitex'],
		['apps/web/test/e2e/care-record.spec.ts', 'spitex'],
		['apps/web/src/lib/components/insights/InsightsPage.svelte', 'insights'],
		['packages/domain/src/insights.ts', 'insights'],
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
