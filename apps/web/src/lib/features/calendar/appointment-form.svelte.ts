import { atTime, minutesToTime, timeToMinutes } from '@clinks/domain/dates';
import type { PartyId } from '@clinks/domain/ids';
import { conflictsFor, withinArrivalWindow } from '@clinks/domain/scheduling';
import type { Appointment, AppointmentKind } from '@clinks/domain/appointments';
import { FormSubmission } from '../../state/form-submission.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { latestEnd, blankFields, fieldsFrom, windowErrors, type AppointmentFields } from './appointment-fields.ts';
import { saveAppointment } from './appointment-submission.ts';
import { withSuggestion } from './title-suggestions.ts';

type AppointmentFormContext = Pick<Workspace, 'fieldErrors' | 'message' | 'run' | 't'> & {
	readonly notify: Pick<Workspace['notify'], 'error' | 'success' | 'warning'>;
	readonly api: Pick<Workspace['api'], 'notify'> & {
		appointments: Pick<Workspace['api']['appointments'], 'create' | 'update' | 'remove' | 'restore'>;
	};
	readonly i18n: Pick<Workspace['i18n'], 'dateTime'>;
	readonly session: Pick<Workspace['session'], 'tenantId' | 'hasModule' | 'tenant' | 'user'>;
};

/** The quick durations offered beside the times, in minutes. */
export const durationPresets = [15, 30, 45, 60, 90] as const;
/** Create or edit an appointment, with live conflict and arrival-window checks. */
export class AppointmentFormModel {
	value = $state<AppointmentFields>(blankFields());
	original = $state.raw<Appointment | null>(null);
	readonly #submission: FormSubmission;
	get busy() {
		return this.#submission.busy;
	}
	get fields() {
		return this.#submission.fields;
	}
	windowEnabled = $state(false);
	/** The location was filled in from the client's care address, so a different client replaces it. */
	locationFromClient = $state(false);
	#services: Partial<Record<AppointmentKind, AppointmentFields['service']>> = {};
	#initial = $state('');
	#workspace: AppointmentFormContext;

	dirty = $derived(JSON.stringify(this.value) !== this.#initial);

	constructor(workspace: AppointmentFormContext) {
		this.#workspace = workspace;
		this.#submission = new FormSubmission(workspace);
	}

	start(appointment: Appointment | null, preset: Partial<AppointmentFields> = {}) {
		this.original = appointment;
		const defaults: AppointmentFields = {
			...blankFields(),
			kind: this.#defaultKind(),
			assigneeId: this.#workspace.session.user?.id ?? null,
		};
		this.value = appointment ? fieldsFrom(appointment) : { ...defaults, ...preset };
		this.windowEnabled = !!(this.value.windowFrom || this.value.windowTo);
		this.locationFromClient = false;
		this.#services = {};
		this.#initial = JSON.stringify(this.value);
		this.#submission.clear();
	}

	changeKind(kind: AppointmentKind) {
		if (kind === this.value.kind) return;
		this.#services[this.value.kind] = this.value.service;
		this.value.kind = kind;
		this.value.service = this.#services[kind] ?? null;
	}

	/** Minutes from start to end; 0 while the end is not after the start. */
	get duration(): number {
		const { startTime, endTime } = this.value;
		if (!startTime || !endTime) return 0;
		return Math.max(0, timeToMinutes(endTime) - timeToMinutes(startTime));
	}

	/** A new start keeps the duration: the end moves along. */
	setStart(time: string) {
		const duration = this.duration;
		this.value.startTime = time;
		if (time && duration > 0) this.value.endTime = minutesToTime(Math.min(timeToMinutes(time) + duration, latestEnd));
	}

	setDuration(minutes: number) {
		const start = timeToMinutes(this.value.startTime || '00:00');
		this.value.endTime = minutesToTime(Math.min(start + minutes, latestEnd));
	}

	/**
	 * Chooses the contact. For a visit the client's care address becomes the location, unless someone typed one; a
	 * location taken from the previous client follows the new one.
	 */
	chooseParty(partyId: PartyId | null, careAddress: string) {
		this.value.partyId = partyId;
		if (this.value.kind !== 'spitex') return;
		if (this.value.location && !this.locationFromClient) return;
		this.value.location = careAddress;
		this.locationFromClient = !!careAddress;
	}

	setLocation(location: string) {
		this.value.location = location;
		this.locationFromClient = false;
	}

	addSuggestion(text: string) {
		this.value.title = withSuggestion(this.value.title, text);
	}

	assignToMe() {
		this.value.assigneeId = this.#workspace.session.user?.id ?? null;
	}

	get assignedToMe(): boolean {
		return !!this.value.assigneeId && this.value.assigneeId === this.#workspace.session.user?.id;
	}

	get dropsService() {
		return Object.entries(this.#services).some(([kind, service]) => kind !== this.value.kind && !!service);
	}

	get dropsWindow() {
		const { kind, windowFrom, windowTo } = this.value;
		if (kind === 'spitex' || !(windowFrom || windowTo)) return false;
		const existing = this.original?.arrivalWindow;
		return kind !== this.original?.kind || windowFrom !== existing?.from || windowTo !== existing?.to;
	}

	removeWindow() {
		this.windowEnabled = false;
		this.value.windowFrom = '';
		this.value.windowTo = '';
		this.#submission.clear();
	}

	get startIso() {
		return atTime(this.value.date, this.value.startTime || '00:00');
	}

	get endIso() {
		return atTime(this.value.date, this.value.endTime || '00:00');
	}

	conflicts(others: readonly Appointment[]): Appointment[] {
		const candidate = {
			id: this.original?.id ?? ('new' as Appointment['id']),
			start: this.startIso,
			end: this.endIso,
			assigneeId: this.value.assigneeId,
			status: this.value.status,
		};
		return conflictsFor(candidate, others);
	}

	get outsideWindow(): boolean {
		if (this.value.kind !== 'spitex' || !this.windowEnabled || !this.value.windowFrom || !this.value.windowTo)
			return false;
		return !withinArrivalWindow(this.startIso, { from: this.value.windowFrom, to: this.value.windowTo });
	}

	async save(): Promise<Appointment | null> {
		if (this.busy) return null;
		const v = $state.snapshot(this.value);
		const withWindow = v.kind === 'spitex' && this.windowEnabled;
		this.#submission.fields = windowErrors(v, withWindow, this.#workspace.t);
		if (Object.keys(this.fields).length) return null;
		const saved = await this.#submission.record(() => saveAppointment(this.#workspace, this.original, v, withWindow));
		if (saved) {
			this.original = saved;
			this.#initial = JSON.stringify(v);
		}
		return saved;
	}

	async remove(): Promise<boolean> {
		const original = this.original;
		if (!original) return false;
		const api = this.#workspace.api.appointments;
		const result = await this.#workspace.run(() => api.remove(original.id), {
			success: 'ui.ws.calendar.deleted',
			undo: () => api.restore(original),
		});
		return result !== null;
	}

	#defaultKind(): AppointmentKind {
		const session = this.#workspace.session;
		if (session.hasModule('physio') && session.tenant?.industry === 'physio') return 'physio';
		if (session.hasModule('spitex') && session.tenant?.industry === 'spitex') return 'spitex';
		return 'meeting';
	}
}
