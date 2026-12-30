import type { ListQueries, WorkspaceApi } from '../../data/workspace-api.ts';
import type { Appointment } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import type { ClientStatus } from '@clinks/domain/client-status';
import { today } from '@clinks/domain/dates';
import type { PartyId } from '@clinks/domain/ids';
import type { ClinicalNote } from '@clinks/domain/physio';
import type { PartyReader } from '../../data/parties/directory.ts';
import { loadPartyView, partyTableNames, type PartyView } from '../../data/parties/directory.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { CareOrders, type OrderContext } from '../care/care-orders.svelte.ts';
import type { PatientFieldsContext } from '../contacts/care-fields.ts';
import { savePatientField } from '../contacts/care-fields.ts';
import { clientStatusOf, setClientStatus } from '../contacts/contact-roles.ts';
import type { FieldEdit } from '../contacts/contact-writes.ts';

type ClientFileContext = PartyReader &
	PatientFieldsContext &
	OrderContext &
	Pick<Workspace, 't'> & {
		readonly api: ListQueries<'appointments' | 'visitNeeds'> & {
			readonly spitexNotes: Pick<WorkspaceApi['spitexNotes'], 'list' | 'create'>;
		};
		readonly session: Pick<Workspace['session'], 'user'>;
	};

/** A client's file: care documentation and visits. */
export class ClientFileModel {
	readonly orders: CareOrders;
	readonly resource: Resource<{
		client: PartyView;
		status: ClientStatus;
		visits: Appointment[];
		notes: ClinicalNote[];
		needs: VisitNeed[];
	}>;
	draft = $state({ subjective: '', objective: '', assessment: '', plan: '' });
	busy = $state(false);
	#workspace: ClientFileContext;
	#id: PartyId;

	constructor(workspace: ClientFileContext, id: PartyId) {
		this.#workspace = workspace;
		this.#id = id;
		this.orders = new CareOrders(workspace, id);
		this.resource = new Resource(
			workspace.changes,
			[...partyTableNames, 'appointments', 'notes', 'visitNeeds'],
			async () => {
				const [client, visits, notes, needs] = await Promise.all([
					loadPartyView(workspace, id),
					workspace.api.appointments.list((row) => row.partyId === id),
					workspace.api.spitexNotes.list((row) => row.partyId === id && row.kind === 'spitex'),
					workspace.api.visitNeeds.list((row) => row.partyId === id && !row.retired),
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
