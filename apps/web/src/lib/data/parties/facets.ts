import type { Draft, Repository, VersionedRecord } from '@clinks/contracts/repository';
import { defaultClientStatus } from '@clinks/domain/client-status';
import type { PartyId } from '@clinks/domain/ids';
import {
	type ClientFacet,
	type EmployeeFacet,
	type FinanceFacet,
	type PatientFacet,
	type ReferrerFacet,
} from '@clinks/domain/party-facets';
import type { WorkspaceApi } from '../workspace-api.ts';

/**
 * Makes sure a client has the record for the client's own fields, and saves `patch` on it. The record and the
 * client's status are read here, so two quick edits do not create it twice or bring an old status back.
 */
export function writeClientFacet(
	api: Pick<WorkspaceApi, 'clientFacets' | 'partyRoles'>,
	partyId: PartyId,
	patch: Partial<Draft<ClientFacet>>,
): Promise<ClientFacet> {
	return writeRoleFacet(
		api.clientFacets,
		partyId,
		async () => {
			const [role] = await api.partyRoles.list((entry) => entry.partyId === partyId && entry.role === 'client');
			return {
				partyId,
				status: role?.status ?? defaultClientStatus,
				ahvNumber: '',
				insuranceNumber: '',
				billingMode: null,
				careLevel: '',
				klvNote: '',
				region: '',
			};
		},
		patch,
	);
}

/** Makes sure a patient has the record for the patient's own fields, and saves `patch` on it. */
export function writePatientFacet(
	api: Pick<WorkspaceApi, 'patientFacets'>,
	partyId: PartyId,
	patch: Partial<Draft<PatientFacet>>,
): Promise<PatientFacet> {
	return writeRoleFacet(
		api.patientFacets,
		partyId,
		{
			partyId,
			ahvNumber: '',
			insuranceNumber: '',
			billingMode: null,
			referralNote: '',
		},
		patch,
	);
}

// The first two edits can overlap before either has created the facet. Serialize per repository and party.
const facetWrites = new WeakMap<object, Map<PartyId, Promise<unknown>>>();

function writeRoleFacet<Row extends VersionedRecord & { partyId: PartyId }>(
	repo: Repository<Row>,
	partyId: PartyId,
	defaults: Draft<Row> | (() => Promise<Draft<Row>>),
	patch: Partial<Draft<Row>>,
): Promise<Row> {
	const writes = facetWrites.get(repo) ?? new Map<PartyId, Promise<unknown>>();
	facetWrites.set(repo, writes);
	async function save() {
		const [current] = await repo.list((row) => row.partyId === partyId);
		if (current) return repo.update(current.id, current.revision, patch);
		const initial = typeof defaults === 'function' ? await defaults() : defaults;
		return repo.create({ ...initial, ...patch, partyId });
	}
	const pending = (writes.get(partyId) ?? Promise.resolve()).then(save, save);
	writes.set(partyId, pending);
	return pending.finally(() => {
		if (writes.get(partyId) === pending) writes.delete(partyId);
	});
}

export function writeEmployeeFacet(
	api: Pick<WorkspaceApi, 'employeeFacets'>,
	partyId: PartyId,
	patch: Partial<Omit<Draft<EmployeeFacet>, 'partyId'>>,
) {
	return writeRoleFacet(
		api.employeeFacets,
		partyId,
		{
			partyId,
			employeeNumber: '',
			jobTitle: '',
			department: '',
			weeklyTargetMinutes: null,
			active: true,
			userId: null,
			gln: '',
			zsr: '',
		},
		patch,
	);
}
export function writeFinanceFacet(
	api: Pick<WorkspaceApi, 'financeFacets'>,
	partyId: PartyId,
	patch: Partial<Omit<Draft<FinanceFacet>, 'partyId'>>,
) {
	return writeRoleFacet(
		api.financeFacets,
		partyId,
		{
			partyId,
			debtorNumber: '',
			creditorNumber: '',
			iban: '',
			paymentTermDays: null,
			vatNumber: '',
			billingMode: null,
		},
		patch,
	);
}
export function writeReferrerFacet(
	api: Pick<WorkspaceApi, 'referrerFacets'>,
	partyId: PartyId,
	patch: Partial<Omit<Draft<ReferrerFacet>, 'partyId'>>,
) {
	return writeRoleFacet(
		api.referrerFacets,
		partyId,
		{ partyId, glnNumber: '', zsrNumber: '', specialty: '', institution: '' },
		patch,
	);
}
