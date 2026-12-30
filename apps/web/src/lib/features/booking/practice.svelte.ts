import type {
	AvailabilityRuleInput,
	AvailabilityOverrideInput,
	BookingSettingsInput,
	BookingTypeInput,
	BookingTypeView,
} from '@clinks/contracts/booking-admin';
import { BookingSettingsDraft } from './settings-draft.svelte.ts';
import { editableSettings } from './settings-form.ts';
import type { BookingAdminRepository } from '../../data/booking/admin.ts';
import { FormSubmission, type FormFeedback } from '../../state/form-submission.svelte.ts';
import { bookingRole, bookingScope, type BookingAccess } from './access.ts';
import { practiceData, type PracticeData } from './practice-data.ts';

type PracticeContext = FormFeedback & BookingAccess & { readonly booking: BookingAdminRepository };

export class BookingPractice {
	#snapshot = $state.raw<{ data: PracticeData; draft: BookingSettingsDraft | null; active: () => boolean } | null>(
		null,
	);
	#request = 0;
	#submission: FormSubmission;
	selected = $state('me');
	loading = $state(true);
	error = $state('');
	constructor(private readonly workspace: PracticeContext) {
		this.#submission = new FormSubmission(workspace);
	}

	get access() {
		return bookingRole(this.workspace);
	}
	get manage() {
		return this.access === 'manager';
	}
	get busy() {
		return this.loading || this.#submission.busy;
	}
	get #repo() {
		return this.workspace.booking;
	}
	get selectedUser() {
		if (!this.manage) return 'me';
		return this.selected === 'me' ? (this.workspace.session.user?.id ?? 'me') : this.selected;
	}

	get #data() {
		return this.#snapshot?.active() ? this.#snapshot.data : null;
	}
	get settings() {
		return this.#data?.admin?.settings ?? null;
	}
	get draft() {
		return this.#snapshot?.active() ? this.#snapshot.draft : null;
	}
	get templates() {
		return this.#data?.admin?.templates ?? [];
	}
	get types() {
		return this.#data?.admin?.types ?? [];
	}
	get staff() {
		return this.#data?.admin?.staff ?? [];
	}
	get inbox() {
		return this.#data?.admin?.inbox ?? [];
	}
	get rules() {
		return this.#data?.rules ?? [];
	}
	get overrides() {
		return this.#data?.overrides ?? [];
	}

	reset() {
		this.#request++;
		this.#snapshot = null;
		this.selected = 'me';
		this.error = '';
		this.loading = false;
	}

	async load() {
		const scope = bookingScope(this.workspace);
		if (!scope) {
			this.reset();
			return;
		}
		const request = ++this.#request;
		const current = () => request === this.#request && scope.active();
		this.loading = true;
		this.error = '';
		try {
			const data = await practiceData(this.#repo, scope.manager, this.selectedUser);
			if (current()) {
				// Another tab may have reloaded the practice after saving its schedule.
				// Reuse the settings draft only within its originating scope and revision.
				const previous = this.settings;
				const next = data.admin?.settings;
				const reusable =
					next && previous && previous.publicToken === next.publicToken && previous.revision === next.revision;
				const draft = next ? (reusable && this.draft) || new BookingSettingsDraft(next) : null;
				this.#snapshot = {
					data,
					draft,
					active: scope.active,
				};
			}
		} catch (error) {
			if (current()) this.error = this.workspace.message(error);
		} finally {
			if (request === this.#request) {
				if (!scope.active()) this.#snapshot = null;
				this.loading = false;
			}
		}
	}
	async choose(user: string) {
		if (this.busy || !this.manage) return;
		this.selected = user;
		await this.load();
	}

	#submit<T>(action: () => Promise<T>, success?: string) {
		const snapshot = this.#snapshot;
		if (this.busy || !snapshot?.active()) return null;
		return this.#submission.attempt(action, success, () => snapshot === this.#snapshot && snapshot.active());
	}
	async #save(action: () => Promise<unknown>) {
		const saved = await this.#submit(action, 'ui.ws.booking.saved');
		if (saved === null) return false;
		await this.load();
		return true;
	}

	async setEnabled(enabled: boolean) {
		const current = this.settings;
		const draft = this.draft;
		if (!current || !draft || this.busy) return false;
		draft.form.enabled = enabled;
		const saved = await this.#writeSettings({ ...editableSettings(current), enabled }, true);
		if (!saved && this.draft === draft) draft.form.enabled = current.enabled;
		return saved;
	}
	saveSettings(input: BookingSettingsInput) {
		return this.#writeSettings(input, false);
	}

	/** A settings write returns the complete, normalised settings. Keep the other tabs and links mounted. */
	async #writeSettings(input: BookingSettingsInput, publishOnly: boolean) {
		const snapshot = this.#snapshot;
		const admin = snapshot?.data.admin;
		if (!snapshot?.draft || !admin) return false;
		const settings = await this.#submit(() => this.#repo.saveSettings(input), 'ui.ws.booking.saved');
		if (!settings || snapshot !== this.#snapshot || !snapshot.active()) return false;
		const draft = publishOnly ? snapshot.draft : new BookingSettingsDraft(settings);
		if (publishOnly) draft.published(settings);
		this.#snapshot = { ...snapshot, draft, data: { ...snapshot.data, admin: { ...admin, settings } } };
		return true;
	}
	saveType(input: BookingTypeInput, previous?: BookingTypeView) {
		return this.#save(() => this.#repo.saveType(input, previous));
	}
	archiveType(id: string) {
		return this.#save(() => this.#repo.archiveType(id));
	}
	seedTypes() {
		return this.#save(() => this.#repo.seedTypes());
	}
	saveRules(rules: AvailabilityRuleInput[]) {
		return this.#save(() => this.#repo.saveRules(this.selectedUser, rules));
	}
	async saveOverride(input: AvailabilityOverrideInput, confirm: boolean) {
		const result = await this.#submit(() => this.#repo.saveOverride(input, confirm));
		if (result?.override) await this.load();
		return result;
	}
	removeOverride(id: string) {
		return this.#save(() => this.#repo.removeOverride(id));
	}
	importHolidays(canton: NonNullable<BookingSettingsInput['canton']>, year: number) {
		return this.#save(() => this.#repo.importHolidays(canton, year));
	}
	decide(id: string, approve: boolean, note: string) {
		return this.#save(() => this.#repo.decide(id, approve, note));
	}
}
