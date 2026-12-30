import { invoiceHooks } from '../../src/services/sync/billing.ts';
import { workspaceSchemas } from '@clinks/contracts/workspace-schemas';
import { employeeFacetSchema, financeFacetSchema } from '@clinks/contracts/forms/facets';
import { writeValidationIssues } from '@clinks/contracts/forms/validation';
import { syncedTableNames } from '@clinks/sync-schema/tables';
import { expect, it, vi } from 'vitest';
import { dbToFields, fieldsToDb } from '../../src/services/sync/rows.ts';
import { enforceWriteInvariants } from '../../src/services/sync/validation.ts';

it('preserves server-owned fields on read and excludes them from writes', () => {
	const fields = dbToFields('parties', { displayName: 'A', labels: ['label'], newsletter: 'active' });
	expect(fields.newsletter).toBe('active');
	expect(fieldsToDb('parties', fields)).toEqual({ displayName: 'A', labels: '["label"]', language: null });
});

it('accepts an identical clinical note replay but rejects edits before planning', () => {
	const check = vi.fn();
	const scope = { userId: 'author', plan: { check } };
	const stored = { text: 'original' };
	const replay = (text: string) =>
		enforceWriteInvariants(scope, 'physio_notes', 'PUT', { stored, fields: { text }, merged: { text } });
	expect(replay('original')).toBe('skip');
	expect(() => replay('edited')).toThrow('error.forbidden');
	expect(check).not.toHaveBeenCalled();
});

it('keeps the plan check mandatory for tables with their own rules', () => {
	const check = vi.fn();
	const stored = { folder: 'draft' };
	const merged = { folder: 'sent' };
	expect(() =>
		enforceWriteInvariants({ userId: 'author', plan: { check } }, 'mails', 'PATCH', { stored, fields: merged, merged }),
	).toThrow('error.forbidden');
	expect(check).toHaveBeenCalledWith('mails', 'PATCH', stored, merged);
});

it('validates exactly the same tables that the two sync clients can upload', () => {
	expect(Object.keys(workspaceSchemas).sort()).toEqual(syncedTableNames.toSorted());
});

it('keeps the exception for unchanged legacy identifiers local to the affected facets', () => {
	expect(workspaceSchemas.finance_facets).toBe(financeFacetSchema);
	expect(workspaceSchemas.employee_facets).toBe(employeeFacetSchema);
	const legacy = { iban: 'invalid', gln: 'invalid' };
	const invalid = (schema: typeof financeFacetSchema | typeof employeeFacetSchema, key: string, before?: object) =>
		writeValidationIssues(schema, legacy, before).some((issue) => issue.path[0] === key);
	expect(invalid(financeFacetSchema, 'iban')).toBe(true);
	expect(invalid(financeFacetSchema, 'iban', legacy)).toBe(false);
	expect(invalid(financeFacetSchema, 'iban', { iban: 'different' })).toBe(true);
	expect(invalid(employeeFacetSchema, 'gln', legacy)).toBe(true);
});

it.each([
	['draft', true],
	['cancelled', true],
	['open', false],
	['paid', false],
] as const)('chooses the right invoice references when patching a %s invoice', (status, editable) => {
	const hooks = invoiceHooks({ issue: vi.fn() });
	const stored = { status, partyId: 'before', appointmentIds: ['appointment'] };
	const fields = { partyId: 'after' };
	const merged = { ...stored, ...fields };
	expect(hooks.references?.({ stored, fields, merged })).toEqual(editable ? merged : fields);
});
