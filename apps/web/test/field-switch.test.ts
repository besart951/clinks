import { describe, expect, it } from 'vitest';
import type { TenantId } from '@clinks/domain/ids';
import type { ModuleKey } from '@clinks/domain/modules';
import { fieldSwitch, fieldsOf } from '../src/lib/features/shell/field-switch.ts';

const tenant = (id: string, industry: 'physio' | 'spitex' | 'services', modules: ModuleKey[]) => ({
	id: id as TenantId,
	industry,
	enabledModules: modules,
});
const physio = tenant('t-physio', 'physio', ['mail', 'planner', 'physio']);
const spitex = tenant('t-spitex', 'spitex', ['mail', 'planner', 'spitex']);
const both = tenant('t-both', 'physio', ['physio', 'spitex']);
const office = tenant('t-office', 'services', ['mail']);

describe('field switch', () => {
	it('reads the fields from the booked modules, else from the industry', () => {
		expect(fieldsOf(physio)).toEqual(['physio']);
		expect(fieldsOf(both)).toEqual(['physio', 'spitex']);
		expect(fieldsOf(tenant('t-old', 'spitex', []))).toEqual(['spitex']);
		expect(fieldsOf(office)).toEqual([]);
	});

	it('switches to the workspace of the other field and keeps the current one marked', () => {
		expect(fieldSwitch(physio, [physio, spitex])).toEqual({
			choices: [
				{ field: 'physio', tenantId: null },
				{ field: 'spitex', tenantId: 't-spitex' },
			],
			current: 'physio',
			filters: false,
		});
		expect(fieldSwitch(spitex, [physio, spitex])?.current).toBe('spitex');
	});

	it('filters within a workspace that has both, and is absent with one field only', () => {
		expect(fieldSwitch(both, [both])).toMatchObject({ filters: true, current: null });
		expect(fieldSwitch(physio, [physio, office])).toBeNull();
		expect(fieldSwitch(office, [office, physio])).toBeNull();
		expect(fieldSwitch(null, [physio])).toBeNull();
	});
});
