import { defaultAppointmentMail, type AppointmentMailSettings } from '@clinks/domain/appointment-mail';
import type { TableChanges } from '../../data/table-changes.ts';
import type { AppointmentMailGateway } from '../../data/mail/settings.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';
import { FormSubmission, type FormFeedback } from '../../state/form-submission.svelte.ts';
import { Resource } from '../../state/resource.svelte.ts';

type AppointmentMailContext = ScopedSource &
	FormFeedback & {
		readonly mailSettings: AppointmentMailGateway;
		readonly changes: TableChanges;
	};

export class AppointmentMailModel {
	readonly #workspace: AppointmentMailContext;
	readonly resource: Resource<AppointmentMailSettings>;
	readonly #save: FormSubmission;
	value = $state<AppointmentMailSettings>({ ...defaultAppointmentMail });
	#saved = $state('');

	constructor(workspace: AppointmentMailContext) {
		this.#workspace = workspace;
		this.#save = new FormSubmission(workspace);
		this.resource = new Resource(
			workspace.changes,
			[],
			() => workspace.mailSettings.appointmentMail(),
			(value) => {
				this.value = { ...value };
				this.#saved = JSON.stringify(value);
			},
		);
	}
	get loaded() {
		return this.resource.status === 'ready';
	}
	get busy() {
		return this.#save.busy;
	}
	get fields() {
		return this.#save.fields;
	}
	get dirty() {
		return this.loaded && JSON.stringify(this.value) !== this.#saved;
	}

	async save() {
		if (!this.dirty || this.busy) return;
		const submitted = { ...this.value };
		const scope = sessionScope(this.#workspace);
		const saved = await this.#save.record(
			async () => {
				await this.#workspace.mailSettings.saveAppointmentMail(submitted);
				return true;
			},
			(outcome) =>
				scope.active() && (outcome === 'success' || JSON.stringify(this.value) === JSON.stringify(submitted)),
		);
		if (!saved || !scope.active()) return;
		this.#saved = JSON.stringify(submitted);
		this.#workspace.notify.success(this.#workspace.t('ui.ws.appointment_mail.saved'));
	}
}
