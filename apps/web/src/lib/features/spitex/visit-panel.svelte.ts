import type { Appointment } from '@clinks/domain/appointments';
import { minutesBetween, timeToMinutes } from '@clinks/domain/dates';
import { findPlacement, type Placement } from '@clinks/domain/tour-slots';
import type { Workspace } from '../../workspace-context.ts';
import type { Person } from '../collaboration/people.svelte';
import type { TourActions } from './tour-actions.svelte';

/** Free with confirmed hours, free although nobody confirmed the hours, or not free for the whole visit. */
export const candidateGroups = ['recommended', 'unclear', 'unavailable'] as const;
export type CandidateGroup = (typeof candidateGroups)[number];

export interface Candidate {
	person: Person;
	group: CandidateGroup;
	/** Minutes already planned for the person on this day. */
	planned: number;
	placement: Placement | null;
	/** Why the person fits or does not, in one line; empty when there is nothing to add. */
	note: string;
}

/** Who can take one open visit at the chosen start. The plan beside it shows where the visit would land. */
export class VisitPanelModel {
	error = $state('');
	#time = $state<string | null>(null);
	readonly #staff: () => Person[];

	constructor(
		readonly workspace: Pick<Workspace, 't'>,
		readonly actions: TourActions,
		readonly visitId: Appointment['id'],
		staff: () => Person[],
	) {
		this.#staff = staff;
	}

	/** A saved treatment can arrive while the panel is open: the window, duration and revision follow the plan. */
	readonly visit = $derived.by(
		() => this.actions.model.assignableOpen.find((visit) => visit.id === this.visitId) ?? null,
	);
	/** The start as office time; empty for a visit without a preferred time until one is entered. */
	readonly time = $derived.by(() => {
		if (this.#time !== null || !this.visit) return this.#time ?? '';
		return this.visit.durationOnly ? '' : this.actions.officeClock.format(new Date(this.visit.start));
	});
	readonly minutes = $derived(this.visit ? minutesBetween(this.visit.start, this.visit.end) : 0);
	readonly outside = $derived.by(() => {
		const window = this.visit?.arrivalWindow;
		return !!window && !!this.time && (this.time < window.from || this.time > window.to);
	});

	readonly candidates = $derived.by((): Candidate[] => {
		const { visit, time } = this;
		const day = this.actions.model.slots;
		if (!visit || !day || !time) return [];
		const target = timeToMinutes(time);
		return this.#staff()
			.map((person): Candidate => {
				const placement = findPlacement([visit], target, person.id, day);
				const confirmed = day.people.some((row) => row.userId === person.id && row.confirmed);
				return {
					person,
					placement,
					group: !placement ? 'unavailable' : confirmed ? 'recommended' : 'unclear',
					planned: this.actions.model.minutesFor(person.id, day.date),
					note: placement ? this.#familiar(visit, person) : this.#obstacle(visit, person, target),
				};
			})
			.sort((a, b) => a.planned - b.planned || a.person.name.localeCompare(b.person.name));
	});

	in(group: CandidateGroup) {
		return this.candidates.filter((candidate) => candidate.group === group);
	}

	setTime(value: string) {
		this.#time = value;
		this.error = '';
		this.point(null);
	}

	/** Shows the visit in this person's row of the plan, or takes it away again. */
	point(candidate: Candidate | null) {
		const { visit, time } = this;
		this.actions.selection.proposed =
			candidate && visit && time
				? { key: candidate.person.id, preview: this.actions.propose(visit, timeToMinutes(time), candidate.person.id) }
				: null;
	}

	assign({ placement }: Candidate) {
		const { visit, time } = this;
		if (!visit || !placement || !time) return;
		this.error = '';
		this.point(null);
		return this.actions.save(visit, timeToMinutes(time), placement, (message) => (this.error = message));
	}

	/** The person already sees this client on the same day: the visit closest in time says so. */
	#familiar(visit: Appointment, person: Person) {
		if (!visit.partyId) return '';
		const at = Date.parse(visit.start);
		const [near] = this.actions.model.day
			.filter((row) => row.assigneeId === person.id && row.partyId === visit.partyId && row.status !== 'cancelled')
			.sort((a, b) => Math.abs(Date.parse(a.start) - at) - Math.abs(Date.parse(b.start) - at));
		return near ? this.workspace.t('ui.ws.plan_panel.familiar', { time: this.#clock(near.start) }) : '';
	}

	#obstacle(visit: Appointment, person: Person, target: number) {
		const minutesAt = (value: string) => timeToMinutes(this.#clock(value));
		const until = target + minutesBetween(visit.start, visit.end);
		const hit = this.actions.model.day.find((row) => {
			if (row.assigneeId !== person.id || row.status === 'cancelled') return false;
			const start = minutesAt(row.start);
			return start < until && target < start + minutesBetween(row.start, row.end);
		});
		if (!hit) return this.workspace.t('ui.ws.plan_panel.not_free');
		return this.workspace.t('ui.ws.plan_panel.overlap', {
			name: this.actions.model.clientOf(hit)?.name || hit.title,
			time: this.#clock(hit.start),
		});
	}

	#clock(value: string) {
		return this.actions.officeClock.format(new Date(value));
	}
}
