import { toast } from 'svelte-sonner';
import { addDays, today } from '@clinks/domain/dates';
import { newId, type PartyId, type SeriesId, type UserId } from '@clinks/domain/ids';
import { seriesSlots } from '@clinks/domain/scheduling';
import type { PhysioService } from '@clinks/domain/appointments';
import type { ClinicalNote, PhysioTariff, Prescription } from '@clinks/domain/physio';
import type { Draft } from '@clinks/contracts/repository';
import type { Workspace } from '../../workspace.svelte.ts';

/** The saving state each form here owns: whether it is busy, the field errors and the toast for the outcome. */
class Submission {
	busy = $state(false);
	fields = $state<{ [field: string]: string }>({});
	#workspace: Workspace;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
	}

	clear() {
		this.fields = {};
	}

	async attempt(
		action: () => Promise<unknown>,
		success: string,
		params: { [name: string]: string | number } = {},
	): Promise<boolean> {
		this.busy = true;
		this.fields = {};
		try {
			await action();
			toast.success(this.#workspace.t(success, params));
			return true;
		} catch (error) {
			this.fields = this.#workspace.fieldErrors(error);
			if (Object.keys(this.fields).length === 0) toast.error(this.#workspace.message(error));
			return false;
		} finally {
			this.busy = false;
		}
	}
}

export class PrescriptionForm {
	value = $state<Draft<Prescription>>({
		partyId: '' as PartyId,
		doctor: '',
		diagnosis: '',
		tariff: '7301',
		sessionsPrescribed: 9,
		issuedOn: today(),
		validUntil: addDays(today(), 70),
	});
	original = $state.raw<Prescription | null>(null);
	#workspace: Workspace;
	#submission: Submission;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.#submission = new Submission(workspace);
	}

	get busy() {
		return this.#submission.busy;
	}

	get fields() {
		return this.#submission.fields;
	}

	start(partyId: PartyId, prescription: Prescription | null) {
		this.original = prescription;
		this.value = prescription
			? structuredClone($state.snapshot(prescription))
			: {
					partyId,
					doctor: '',
					diagnosis: '',
					tariff: '7301' as PhysioTariff,
					sessionsPrescribed: 9,
					issuedOn: today(),
					validUntil: addDays(today(), 70),
				};
		this.#submission.clear();
	}

	save() {
		const api = this.#workspace.api.prescriptions;
		const draft = $state.snapshot(this.value) as Draft<Prescription>;
		return this.#submission.attempt(
			() => (this.original ? api.update(this.original.id, this.original.revision, draft) : api.create(draft)),
			'ui.ws.physio.prescription_saved',
		);
	}
}

export class NoteForm {
	date = $state(today());
	subjective = $state('');
	objective = $state('');
	assessment = $state('');
	plan = $state('');
	#workspace: Workspace;
	#submission: Submission;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.#submission = new Submission(workspace);
	}

	get busy() {
		return this.#submission.busy;
	}

	get fields() {
		return this.#submission.fields;
	}

	get empty() {
		return ![this.subjective, this.objective, this.assessment, this.plan].some((value) => value.trim());
	}

	async save(partyId: PartyId) {
		const ok = await this.#submission.attempt(
			() =>
				this.#workspace.api.physioNotes.create({
					kind: 'physio',
					partyId,
					appointmentId: null,
					date: this.date,
					authorId: this.#workspace.session.user!.id,
					subjective: this.subjective,
					objective: this.objective,
					assessment: this.assessment,
					plan: this.plan,
				} satisfies Draft<ClinicalNote>),
			'ui.ws.physio.note_saved',
		);
		if (ok) {
			this.subjective = '';
			this.objective = '';
			this.assessment = '';
			this.plan = '';
		}
		return ok;
	}
}

export class SeriesForm {
	firstDate = $state(addDays(today(), 1));
	time = $state('08:00');
	duration = $state(30);
	weekdays = $state<number[]>([1, 4]);
	count = $state(9);
	service = $state<PhysioService>('general');
	assigneeId = $state<UserId | null>(null);
	#workspace: Workspace;
	#submission: Submission;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.#submission = new Submission(workspace);
	}

	get busy() {
		return this.#submission.busy;
	}

	get fields() {
		return this.#submission.fields;
	}

	get preview() {
		return seriesSlots({
			firstDate: this.firstDate,
			time: this.time,
			durationMinutes: this.duration,
			weekdays: this.weekdays,
			count: this.count,
		});
	}

	toggleWeekday(day: number) {
		this.weekdays = this.weekdays.includes(day)
			? this.weekdays.filter((candidate) => candidate !== day)
			: [...this.weekdays, day].sort();
	}

	start(remaining: number, assigneeId: UserId | null) {
		this.count = Math.max(remaining, 1);
		this.assigneeId = assigneeId;
		this.firstDate = addDays(today(), 1);
		this.#submission.clear();
	}

	save(partyId: PartyId, title: string) {
		const seriesId = newId<SeriesId>();
		const slots = this.preview;
		const api = this.#workspace.api.appointments;
		return this.#submission.attempt(
			async () => {
				for (const slot of slots) {
					await api.create({
						title,
						kind: 'physio',
						status: 'planned',
						partyId,
						assigneeId: this.assigneeId,
						start: slot.start,
						end: slot.end,
						location: '',
						notes: '',
						seriesId,
						service: this.service,
						arrivalWindow: null,
						billedInvoiceId: null,
					});
				}
			},
			'ui.ws.physio.series_created',
			{ count: slots.length },
		);
	}
}
