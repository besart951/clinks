import type {
	BookingSettingsView,
	BookingTypeView,
	AvailabilityRuleInput,
	AvailabilityOverrideView,
	BookingTherapist,
	BookingInboxItem,
} from '@clinks/contracts/booking-admin';
import type { Workspace } from '#lib/workspace.svelte';

export class BookingPractice {
	settings = $state<BookingSettingsView | null>(null);
	types = $state<BookingTypeView[]>([]);
	staff = $state<BookingTherapist[]>([]);
	templates = $state<{ id: string; title: string }[]>([]);
	rules = $state<AvailabilityRuleInput[]>([]);
	overrides = $state<AvailabilityOverrideView[]>([]);
	inbox = $state<BookingInboxItem[]>([]);
	selected = $state('me');
	busy = $state(false);
	loading = $state(true);
	error = $state('');
	private request = 0;
	constructor(readonly workspace: Workspace) {}
	get manage() {
		return this.workspace.session.can('booking.manage');
	}
	get repo() {
		return this.workspace.booking;
	}
	get selectedUser() {
		return this.manage && this.selected === 'me' ? this.workspace.session.user!.id : this.selected;
	}
	async load() {
		const id = ++this.request;
		this.loading = true;
		this.error = '';
		try {
			const [rules, overrides, admin] = await Promise.all([
				this.repo.rules(this.selectedUser),
				this.repo.overrides(),
				this.manage
					? Promise.all([
							this.repo.settings(),
							this.repo.types(),
							this.repo.therapists(),
							this.repo.contractTemplates(),
							this.repo.inbox(),
						])
					: null,
			]);
			if (id !== this.request) return;
			this.rules = rules;
			this.overrides = overrides;
			if (admin) [this.settings, this.types, this.staff, this.templates, this.inbox] = admin;
		} catch (error) {
			if (id === this.request) this.error = this.workspace.message(error);
		} finally {
			if (id === this.request) this.loading = false;
		}
	}
	async choose(user: string) {
		this.selected = user;
		await this.load();
	}
	async act(action: () => Promise<unknown>) {
		if (this.busy) return false;
		this.busy = true;
		try {
			const result = await this.workspace.run(
				async () => {
					await action();
					return true;
				},
				{ success: 'ui.ws.booking.saved' },
			);
			if (result) await this.load();
			return !!result;
		} finally {
			this.busy = false;
		}
	}
}
