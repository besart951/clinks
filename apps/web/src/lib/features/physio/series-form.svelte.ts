import type { PhysioService } from '@clinks/domain/appointments';
import { addDays, today } from '@clinks/domain/dates';
import { newId, type PartyId, type SeriesId, type UserId } from '@clinks/domain/ids';
import { seriesSlots } from '@clinks/domain/scheduling';
import type { Workspace } from '../../workspace-context.ts';
import { type FormFeedback, FormSubmission } from '../../state/form-submission.svelte.ts';

type SeriesContext = FormFeedback & { readonly api: Pick<Workspace['api'], 'appointments'> };

export class SeriesForm {
	firstDate = $state(addDays(today(), 1));
	time = $state('08:00');
	duration = $state(30);
	weekdays = $state<number[]>([1, 4]);
	count = $state(9);
	service = $state<PhysioService>('general');
	assigneeId = $state<UserId | null>(null);
	#workspace: SeriesContext;
	#submission: FormSubmission;

	constructor(workspace: SeriesContext) {
		this.#workspace = workspace;
		this.#submission = new FormSubmission(workspace);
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
		return this.#submission.complete(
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
