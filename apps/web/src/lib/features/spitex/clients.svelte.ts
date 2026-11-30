import { today, toCalendarDate } from '@clinks/domain/dates';
import type { ContactId } from '@clinks/domain/ids';
import type { Appointment, ClinicalNote, Contact, TimeEntry, VisitNeed } from '@clinks/domain/types';
import { contactPatch } from '../contacts/contact-fields.ts';
import { clientStatusesById, contactsWithRole, setClientStatus } from '../contacts/contact-roles.ts';
import { loadLabelCatalog, type LabelCatalog } from '../contacts/contact-labels.ts';
import { matchesLabels } from '@clinks/domain/contact-labels';
import { defaultClientStatus, type ClientStatus } from '@clinks/domain/client-status';
import type { LabelId } from '@clinks/domain/ids';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

/** Which weekdays (Monday first) had a visit, for the dot pattern in the client list. */
export function visitWeekdays(visits: Appointment[]): boolean[] {
	const days = Array.from({ length: 7 }, () => false);
	for (const visit of visits) days[(new Date(visit.start).getDay() + 6) % 7] = true;
	return days;
}

export interface ClientRow {
	client: Contact;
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

	constructor(workspace: Workspace) {
		this.resource = new Resource(
			workspace.db,
			['contacts', 'contactRoles', 'appointments', 'labelGroups', 'labels'],
			async () => {
				const [clients, visits, statuses, catalog] = await Promise.all([
					contactsWithRole(workspace, 'client'),
					workspace.api.appointments.list((row) => row.kind === 'spitex' && row.status !== 'cancelled'),
					clientStatusesById(workspace),
					loadLabelCatalog(workspace),
				]);
				const now = new Date().toISOString();
				const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
				const rows = clients.map((client): ClientRow => {
					const own = visits
						.filter((visit) => visit.contactId === client.id)
						.sort((left, right) => left.start.localeCompare(right.start));
					return {
						client,
						status: statuses.get(client.id) ?? defaultClientStatus,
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

	get rows(): ClientRow[] {
		const query = this.search.trim().toLowerCase();
		const byId = this.catalog?.byId;
		const groupOf = (id: LabelId) => byId?.get(id)?.groupId;
		return (this.resource.data?.rows ?? [])
			.filter(
				(row) =>
					(this.status === 'current' ? row.status !== 'ended' : row.status === this.status) &&
					(this.labels.length === 0 || matchesLabels(row.client.labels, this.labels, groupOf)) &&
					(!query ||
						`${row.client.firstName} ${row.client.lastName} ${row.client.address.city}`.toLowerCase().includes(query)),
			)
			.sort((left, right) => left.client.lastName.localeCompare(right.client.lastName, 'de'));
	}
}

/** A client's file: care documentation and visits. */
export class ClientFileModel {
	readonly resource: Resource<{
		client: Contact;
		status: ClientStatus;
		visits: Appointment[];
		notes: ClinicalNote[];
		needs: VisitNeed[];
	}>;
	draft = $state({ subjective: '', objective: '', assessment: '', plan: '' });
	busy = $state(false);
	#workspace: Workspace;
	#id: ContactId;

	constructor(workspace: Workspace, id: ContactId) {
		this.#workspace = workspace;
		this.#id = id;
		this.resource = new Resource(
			workspace.db,
			['contacts', 'contactRoles', 'appointments', 'notes', 'visitNeeds'],
			async () => {
				const [client, visits, notes, needs, roles] = await Promise.all([
					workspace.api.contacts.get(id),
					workspace.api.appointments.list((row) => row.contactId === id),
					workspace.api.spitexNotes.list((row) => row.contactId === id && row.kind === 'spitex'),
					workspace.api.visitNeeds.list((row) => row.contactId === id),
					workspace.api.contactRoles.list((row) => row.contactId === id && row.role === 'client'),
				]);
				return {
					client,
					status: roles[0]?.status ?? defaultClientStatus,
					needs,
					visits: visits.sort((left, right) => right.start.localeCompare(left.start)),
					notes: notes.sort(
						(left, right) => right.date.localeCompare(left.date) || right.createdAt.localeCompare(left.createdAt),
					),
				};
			},
		);
	}

	setStatus(status: ClientStatus) {
		return setClientStatus(this.#workspace, this.#id, status);
	}

	saveField(client: Contact, key: string, value: string, label: string) {
		return this.#workspace.patch(this.#workspace.api.contacts, client, contactPatch(key, value), label);
	}

	async addNote(): Promise<boolean> {
		if (!Object.values(this.draft).some((value) => value.trim())) return false;
		this.busy = true;
		const result = await this.#workspace.run(
			() =>
				this.#workspace.api.spitexNotes.create({
					kind: 'spitex',
					contactId: this.#id,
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
