import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { appointmentKinds, physioServices, spitexServices } from '@clinks/domain/appointments';
import { appointmentKindOptions, appointmentServiceOptions } from '../src/lib/features/calendar/appointment-options.ts';

const key = (text: string) => text;
describe('calendar editor choices', () => {
	it('preserves the catalog order and gates clinical visits on their active module', () => {
		for (const enabled of [[], ['physio'], ['spitex'], ['physio', 'spitex']]) {
			const options = appointmentKindOptions({ hasModule: (module) => enabled.includes(module) }, key);
			assert.deepEqual(
				options.map((option) => option.value),
				['meeting', ...enabled, 'other'],
			);
		}
	});
	it('only offers the services of the selected kind with the corresponding translation keys', () => {
		for (const kind of appointmentKinds) {
			const catalog = kind === 'physio' ? physioServices : kind === 'spitex' ? spitexServices : [];
			assert.deepEqual(
				appointmentServiceOptions(kind, key),
				catalog.map((value) => ({ value, label: `ui.ws.${kind}.service.${value}` })),
			);
		}
	});
});
