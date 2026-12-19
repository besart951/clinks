import { today, toCalendarDate } from '@clinks/domain/dates';
import type { LabelId, PartyId } from '@clinks/domain/ids';
import type { Appointment } from '@clinks/domain/appointments';
import type { TimeEntry, VisitNeed } from '@clinks/domain/care';
import type { ClinicalNote } from '@clinks/domain/physio';
import { clientStatusOf, partiesWithRole, setClientStatus } from '../contacts/contact-roles.ts';
import { loadLabelCatalog, type LabelCatalog } from '../contacts/contact-labels.ts';
import { matchesLabels } from '@clinks/domain/contact-labels';
import type { ClientStatus } from '@clinks/domain/client-status';
import { byPartyName, loadPartyView, partyTableNames, type PartyView } from '../../data/parties.ts';
import type { FieldEdit } from '../contacts/contact-fields.ts';
import { savePatientField } from '../physio/patient-fields.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

/** Which weekdays (Monday first) had a visit, for the dot pattern in the client list. */
export function visitWeekdays(visits: Appointment[]): boolean[] {
	const days = Array.from({ length: 7 }, () => false);
	for (const visit of visits) days[(new Date(visit.start).getDay() + 6) % 7] = true;
	return days;
}

export interface ClientRow {
	client: PartyView;
	status: ClientStatus;
	next: Appointment | null;
	perWeek: number;
	weekdays: boolean[];
}

export class ClientsModel {
	readonly resource: Resource<{ rows: ClientRow[]; catalog: LabelCatalog }>;
	search = $state('');
	/** One status, or `current` for everyone but the ended clients. */
	status = $state<ClientStatus | 'current'>('current');
	/** Only clients with these labels, e.g. a region. */
	labels = $state<LabelId[]>([]);
	withoutNextVisit = $state(false);

	constructor(workspace: Workspace) {
		this.resource = new Resource(
			workspace.db,
			[...partyTableNames, 'appointments', 'labelGroups', 'labels'],
			async () => {
				const [clients, visits, catalog] = await Promise.all([
					partiesWithRole(workspace, 'client'),
					workspace.api.appointments.list((row) => row.kind === 'spitex' && row.status !== 'cancelled'),
					loadLabelCatalog(workspace),
				]);
				const now = new Date().toISOString();
				const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
				const rows = clients.map((client): ClientRow => {
					const own = visits
						.filter((visit) => visit.partyId === client.id)
						.sort((left, right) => left.start.localeCompare(right.start));
					return {
						client,
						status: clientStatusOf(client),
						next: own.find((visit) => visit.start >= now) ?? null,
						perWeek: own.filter((visit) => visit.start >= weekAgo && visit.start < now).length,
						weekdays: visitWeekdays(own.filter((visit) => visit.start >= weekAgo && visit.start < now)),
					};
				});
				return { rows, catalog };
			},
		);
	}

	get catalog(): LabelCatalog | null {
		return this.resource.data?.catalog ?? null;
	}

	readonly #matching = $derived.by(() => {
		const query = this.search.trim().toLowerCase();
		const byId = this.catalog?.byId;
		const groupOf = (id: LabelId) => byId?.get(id)?.groupId;
		return (this.resource.data?.rows ?? [])
			.filter(
				(row) =>
					(this.status === 'current' ? row.status !== 'ended' : row.status === this.status) &&
					(this.labels.length === 0 || matchesLabels(row.client.party.labels, this.labels, groupOf)) &&
					(!query || `${row.client.name} ${row.client.care.address?.city ?? ''}`.toLowerCase().includes(query)),
			)
			.sort((left, right) => byPartyName(left.client, right.client));
	});

	readonly unplanned = $derived(this.#matching.filter((row) => row.status === 'active' && row.next === null));

	get rows(): ClientRow[] {
		return this.withoutNextVisit ? this.unplanned : this.#matching;
	}
}

/** A client's file: care documentation and visits. */
export class ClientFileModel {
	readonly resource: Resource<{
		client: PartyView;
		status: ClientStatus;
		visits: Appointment[];
		notes: ClinicalNote[];
		needs: VisitNeed[];
	}>;
	draft = $state({ subjective: '', objective: '', assessment: '', plan: '' });
	busy = $state(false);
	#workspace: Workspace;
	#id: PartyId;

	constructor(workspace: Workspace, id: PartyId) {
		this.#workspace = workspace;
		this.#id = id;
		this.resource = new Resource(
			workspace.db,
			[...partyTableNames, 'appointments', 'notes', 'visitNeeds'],
			async () => {
				const [client, visits, notes, needs] = await Promise.all([
					loadPartyView(workspace, id),
					workspace.api.appointments.list((row) => row.partyId === id),
					workspace.api.spitexNotes.list((row) => row.partyId === id && row.kind === 'spitex'),
					workspace.api.visitNeeds.list((row) => row.partyId === id),
				]);
				return {
					client,
					status: clientStatusOf(client),
					needs,
					visits: visits.sort((left, right) => right.start.localeCompare(left.start)),
					notes: notes.sort(
						(left, right) => right.date.localeCompare(left.date) || right.createdAt.localeCompare(left.createdAt),
					),
				};
			},
		);
	}

	/** Sets the status on the client role; nothing to set for a party that is not (or no longer) a client. */
	setStatus(status: ClientStatus) {
		return setClientStatus(this.#workspace, this.#id, status);
	}

	/** Saves one master-data or insurance row: on the client's own record or on the party. */
	saveField(client: PartyView, edit: FieldEdit) {
		return savePatientField(this.#workspace, client, 'client', edit);
	}

	async addNote(): Promise<boolean> {
		if (!Object.values(this.draft).some((value) => value.trim())) return false;
		this.busy = true;
		const result = await this.#workspace.run(
			() =>
				this.#workspace.api.spitexNotes.create({
					kind: 'spitex',
					partyId: this.#id,
					appointmentId: null,
					date: today(),
					authorId: this.#workspace.session.user!.id,
					...$state.snapshot(this.draft),
				}),
			{ success: 'ui.ws.spitex.note_saved' },
		);
		if (result) this.draft = { subjective: '', objective: '', assessment: '', plan: '' };
		this.busy = false;
		return result !== null;
	}
}

/** Weekly time tracking per person, compared with the planned visit time. */
export class TimeTrackingModel {
	readonly resource: Resource<{ entries: TimeEntry[]; visits: Appointment[] }>;
	date = $state(today());
	minutes = $state(480);
	description = $state('');
	#workspace: Workspace;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.db, ['timeEntries', 'appointments'], async () => {
			const since = new Date(Date.now() - 21 * 86_400_000).toISOString();
			const [entries, visits] = await Promise.all([
				workspace.api.timeEntries.list(),
				workspace.api.appointments.list(
					(row) => row.kind === 'spitex' && row.start >= since && row.status !== 'cancelled',
				),
			]);
			return { entries: entries.sort((left, right) => right.date.localeCompare(left.date)), visits };
		});
	}

	plannedMinutes(userId: string, date: string) {
		return (this.resource.data?.visits ?? [])
			.filter((visit) => visit.assigneeId === userId && toCalendarDate(visit.start) === date)
			.reduce((sum, visit) => sum + (new Date(visit.end).getTime() - new Date(visit.start).getTime()) / 60_000, 0);
	}

	async add() {
		const userId = this.#workspace.session.user!.id;
		const result = await this.#workspace.run(
			() =>
				this.#workspace.api.timeEntries.create({
					userId,
					appointmentId: null,
					date: this.date,
					minutes: Number(this.minutes),
					description: this.description,
				}),
			{ success: 'ui.ws.spitex.time_saved' },
		);
		if (result) this.description = '';
	}

	async remove(entry: TimeEntry) {
		const api = this.#workspace.api.timeEntries;
		await this.#workspace.run(() => api.remove(entry.id), {
			success: 'ui.ws.spitex.time_deleted',
			undo: () => api.restore(entry),
		});
	}
}
