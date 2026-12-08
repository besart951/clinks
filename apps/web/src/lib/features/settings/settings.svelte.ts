import type { InlineFieldSpec } from '@clinks/ui/kit/inline-edit';
import { isQrIban, isValidSwissIban } from '@clinks/domain/qr-bill';
import { formatChf, parseChf } from '@clinks/domain/formats';
import { addressField, readAddress } from '../contacts/contact-fields.ts';
import type { InvoiceSettings } from '@clinks/domain/invoicing';
import { toast } from 'svelte-sonner';
import type { SessionId } from '@clinks/domain/ids';
import type { BrowserSession, ModuleKey, NotificationPreferences, PlanCode, Tenant } from '@clinks/domain/types';
import type { BillingSelection, InAppBilling, PlatformInvoice } from '../../data/account.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';
import { maxUploadBytes } from '../collaboration/attachments.svelte.ts';

/** The saving state a settings form owns: whether it is busy, the field errors and the toast for the outcome. */
export class SettingsSubmission {
	busy = $state(false);
	fields = $state<{ [field: string]: string }>({});
	#workspace: Workspace;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
	}

	async attempt<T>(action: () => Promise<T>, success?: string): Promise<T | null> {
		this.busy = true;
		this.fields = {};
		try {
			const result = await action();
			if (success) toast.success(this.#workspace.t(success));
			return result;
		} catch (error) {
			this.fields = this.#workspace.fieldErrors(error);
			toast.error(this.#workspace.message(error));
			return null;
		} finally {
			this.busy = false;
		}
	}
}

/** Company settings edited in place: every row saves on its own, with undo. */
export class CompanySettingsModel {
	#workspace: Workspace;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
	}

	fields(tenant: Tenant): InlineFieldSpec[] {
		const t = (key: string) => this.#workspace.t(key);
		return [
			{
				key: 'name',
				label: t('ui.ws.settings.tenant_name'),
				value: tenant.name,
				validate: (value) => (value ? null : t('ui.ws.inline.required')),
			},
			// One row that edits in four inputs, like a contact's address; the postal code suggests the place.
			addressField(tenant.address, {
				t: (key, params) => this.#workspace.t(key, params),
				date: (value) => this.#workspace.i18n.date(value),
			}),
			{ key: 'vatNumber', label: t('ui.ws.settings.vat_number'), value: tenant.vatNumber, mono: true },
			{
				key: 'iban',
				label: t('ui.ws.settings.iban'),
				value: tenant.iban,
				kind: 'iban',
				validate: (value) =>
					value === '' || (isValidSwissIban(value) && !isQrIban(value)) ? null : t('ui.ws.settings.iban_invalid'),
			},
			{
				key: 'qrIban',
				label: t('ui.ws.settings.qr_iban'),
				value: tenant.qrIban,
				kind: 'iban',
				validate: (value) => (value === '' || isQrIban(value) ? null : t('ui.ws.settings.qr_iban_invalid')),
			},
		];
	}

	/** Payment term, footer and delivery of the workspace's invoices; saved under `invoiceSettings`. */
	invoiceFields(tenant: Tenant): InlineFieldSpec[] {
		const t = (key: string) => this.#workspace.t(key);
		const settings = tenant.invoiceSettings;
		return [
			{
				key: 'invoice.paymentTermDays',
				label: t('ui.ws.settings.payment_term'),
				value: String(settings.paymentTermDays),
				validate: (value) =>
					/^\d{1,3}$/.test(value) && Number(value) <= 120 ? null : t('ui.ws.settings.payment_term_invalid'),
			},
			{
				key: 'invoice.delivery',
				label: t('ui.ws.settings.delivery'),
				value: settings.delivery,
				kind: 'select',
				options: (['auto', 'attachment', 'link'] as const).map((value) => ({
					value,
					label: t(`ui.ws.settings.delivery_${value}`),
				})),
			},
			{
				key: 'invoice.replyTo',
				label: t('ui.ws.settings.reply_to'),
				value: settings.replyTo ?? '',
				display: settings.replyTo || t('ui.ws.settings.reply_to_sender'),
				validate: (value) =>
					value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? null : t('ui.ws.settings.reply_to_invalid'),
			},
			{ key: 'invoice.footer', label: t('ui.ws.settings.invoice_footer'), value: settings.footer },
		];
	}

	/** The three reminder levels, each with the days it gives to pay, its fee and an own text. */
	reminderLevels(tenant: Tenant): { level: number; title: string; fields: InlineFieldSpec[] }[] {
		const t = (key: string, params?: { [name: string]: string | number }) => this.#workspace.t(key, params);
		return tenant.invoiceSettings.reminders.map((step, index) => ({
			level: index + 1,
			title: t('ui.ws.settings.reminder_level', { level: index + 1 }),
			fields: [
				{
					key: `reminder.${index}.days`,
					label: t('ui.ws.settings.reminder_days'),
					value: String(step.days),
					validate: (value) =>
						/^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= 90
							? null
							: t('ui.ws.settings.reminder_days_invalid'),
				},
				{
					key: `reminder.${index}.fee`,
					label: t('ui.ws.settings.reminder_fee'),
					value: formatChf(step.fee),
					kind: 'money',
					display: step.fee > 0 ? this.#workspace.i18n.money(step.fee) : t('ui.ws.settings.reminder_no_fee'),
					validate: (value) => {
						const fee = parseChf(value);
						return fee !== null && fee >= 0 && fee < 100_000 ? null : t('ui.ws.settings.reminder_fee_invalid');
					},
				},
				{
					key: `reminder.${index}.text`,
					label: t('ui.ws.settings.reminder_text'),
					value: step.text,
					kind: 'textarea',
					display: step.text || t('ui.ws.settings.reminder_default_text'),
				},
			],
		}));
	}

	/** Default interest on reminders: on or off for the whole workspace. */
	interestFields(tenant: Tenant): InlineFieldSpec[] {
		const t = (key: string) => this.#workspace.t(key);
		return [
			{
				key: 'invoice.defaultInterest',
				label: t('ui.ws.settings.default_interest'),
				value: tenant.invoiceSettings.defaultInterest ? 'on' : 'off',
				kind: 'select',
				options: [
					{ value: 'off', label: t('ui.ws.settings.default_interest_off') },
					{ value: 'on', label: t('ui.ws.settings.default_interest_on') },
				],
			},
		];
	}

	regionalFields(tenant: Tenant): InlineFieldSpec[] {
		const t = (key: string) => this.#workspace.t(key);
		return [
			{
				key: 'locale',
				label: t('ui.ws.settings.default_language'),
				value: tenant.locale,
				kind: 'select',
				options: [
					{ value: 'de-CH', label: 'Deutsch (Schweiz)' },
					{ value: 'en-US', label: 'English (US)' },
				],
			},
			{
				key: 'timeZone',
				label: t('ui.ws.settings.time_zone'),
				value: tenant.timeZone,
				kind: 'select',
				options: ['Europe/Zurich', 'Europe/Berlin', 'Europe/Vienna'].map((zone) => ({ value: zone, label: zone })),
			},
		];
	}

	saveField(field: InlineFieldSpec, value: string) {
		const tenant = this.#workspace.session.tenant!;
		if (field.key.startsWith('invoice.') || field.key.startsWith('reminder.')) {
			// A plain copy: the session's tenant is reactive state, which storage cannot clone.
			const previous = $state.snapshot(tenant.invoiceSettings) as Tenant['invoiceSettings'];
			const invoiceSettings = invoiceSettingsWith(previous, field.key, value);
			return this.#apply({ invoiceSettings }, { invoiceSettings: previous }, this.#savedName(field));
		}
		const address = field.key === 'address';
		const patch: Partial<Tenant> = address
			? { address: { ...tenant.address, ...readAddress(value) } }
			: { [field.key]: value };
		const previous: Partial<Tenant> = address
			? { address: tenant.address }
			: { [field.key]: tenant[field.key as keyof Tenant] };
		return this.#apply(patch, previous, field.label);
	}

	/** What the confirmation names: a reminder field with its level, since all three levels share their labels. */
	#savedName(field: InlineFieldSpec): string {
		const [scope, index] = field.key.split('.');
		if (scope !== 'reminder') return field.label;
		return `${this.#workspace.t('ui.ws.settings.reminder_level', { level: Number(index) + 1 })}: ${field.label}`;
	}

	setBrandColor(color: string) {
		const tenant = this.#workspace.session.tenant!;
		return this.#apply(
			{ brandColor: color },
			{ brandColor: tenant.brandColor },
			this.#workspace.t('ui.ws.settings.brand_color'),
		);
	}

	async setLogo(file: File | undefined) {
		if (!file) return;
		if (file.size > maxUploadBytes) {
			toast.error(this.#workspace.t('error.ws.file_too_large'));
			return;
		}
		const tenant = this.#workspace.session.tenant!;
		await this.#apply(
			{ logoDataUrl: await this.#workspace.platform.files.readAsDataUrl(file) },
			{ logoDataUrl: tenant.logoDataUrl },
			this.#workspace.t('ui.ws.settings.logo'),
		);
	}

	removeLogo() {
		const tenant = this.#workspace.session.tenant!;
		return this.#apply(
			{ logoDataUrl: null },
			{ logoDataUrl: tenant.logoDataUrl },
			this.#workspace.t('ui.ws.settings.logo'),
		);
	}

	async #apply(patch: Partial<Tenant>, previous: Partial<Tenant>, label: string) {
		const { account, session } = this.#workspace;
		const saved = await this.#workspace.run(() => account.updateTenant(patch), {
			success: 'ui.ws.inline.saved',
			successParams: { field: label },
			undo: async () => {
				await account.updateTenant(previous);
				await session.refresh();
			},
		});
		if (saved) await session.refresh();
		return saved;
	}
}

export class ProfileModel {
	#workspace: Workspace;
	#saving: SettingsSubmission;
	firstName = $state('');
	lastName = $state('');
	email = $state('');
	avatarDataUrl = $state<string | null>(null);
	mailSignature = $state('');
	preferences = $state<NotificationPreferences>({ inApp: true, email: true, push: false, digest: 'daily' });
	currentPassword = $state('');
	newPassword = $state('');
	twoFactorCode = $state('');
	twoFactorPassword = $state('');
	twoFactorSecret = $state('');
	recoveryCodes = $state<string[]>([]);
	readonly sessions: Resource<BrowserSession[]>;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.#saving = new SettingsSubmission(workspace);
		this.sessions = new Resource(workspace.db, ['sessions'], () => workspace.account.sessions());
	}

	get busy() {
		return this.#saving.busy;
	}

	get fields() {
		return this.#saving.fields;
	}

	set fields(fields: { [field: string]: string }) {
		this.#saving.fields = fields;
	}

	load() {
		const user = this.#workspace.session.user;
		if (!user) return;
		this.firstName = user.firstName;
		this.lastName = user.lastName;
		this.email = user.email;
		this.avatarDataUrl = user.avatarDataUrl;
		this.mailSignature = user.mailSignature ?? '';
		this.preferences = { ...user.notificationPreferences };
	}

	/** The personal details as in-place rows: each saves on its own, with undo. The e-mail is the sign-in with the API. */
	personalFields(): InlineFieldSpec[] {
		const t = (key: string) => this.#workspace.t(key);
		const required = (value: string) => (value.trim() ? null : t('ui.ws.inline.required'));
		return [
			{ key: 'firstName', label: t('ui.ws.field.first_name'), value: this.firstName, validate: required },
			{ key: 'lastName', label: t('ui.ws.field.last_name'), value: this.lastName },
			{
				key: 'email',
				label: t('ui.email'),
				value: this.email,
				kind: 'email',
				mode: this.#workspace.remote ? 'readonly' : 'edit',
				validate: required,
			},
			{ key: 'mailSignature', label: t('ui.ws.settings.mail_signature'), value: this.mailSignature, kind: 'textarea' },
		];
	}

	saveField(field: InlineFieldSpec, value: string) {
		const key = field.key as 'firstName' | 'lastName' | 'email' | 'mailSignature';
		const previous = this[key];
		this[key] = value;
		return this.#persist(field.label, () => (this[key] = previous));
	}

	/** A switch or the digest: saved as soon as it changes. */
	setPreferences(patch: Partial<NotificationPreferences>) {
		const previous = { ...this.preferences };
		this.preferences = { ...this.preferences, ...patch };
		return this.#persist(this.#workspace.t('ui.ws.settings.notifications'), () => (this.preferences = previous));
	}

	async setAvatar(file: File | undefined) {
		if (!file) return;
		if (file.size > maxUploadBytes) {
			toast.error(this.#workspace.t('error.ws.file_too_large'));
			return;
		}
		const previous = this.avatarDataUrl;
		this.avatarDataUrl = await this.#workspace.platform.files.readAsDataUrl(file);
		await this.#persist(this.#workspace.t('ui.ws.settings.photo'), () => (this.avatarDataUrl = previous));
	}

	#profile() {
		return {
			firstName: this.firstName,
			lastName: this.lastName,
			email: this.email,
			avatarDataUrl: this.avatarDataUrl,
			mailSignature: this.mailSignature,
			notificationPreferences: $state.snapshot(this.preferences),
		};
	}

	/** Saves the profile after one change; a failure puts the value back, «Rückgängig» restores and saves it again. */
	async #persist(label: string, restore: () => void) {
		const { account, session } = this.#workspace;
		const saved = await this.#workspace.run(() => account.updateProfile(this.#profile()), {
			success: 'ui.ws.inline.saved',
			successParams: { field: label },
			undo: async () => {
				restore();
				await account.updateProfile(this.#profile());
				await session.refresh();
			},
		});
		if (saved === null) restore();
		else await session.refresh();
		return saved;
	}

	async changePassword() {
		const ok = await this.#saving.attempt(
			() => this.#workspace.account.changePassword(this.currentPassword, this.newPassword),
			'ui.ws.settings.password_changed',
		);
		if (ok !== null) {
			this.currentPassword = '';
			this.newPassword = '';
		}
	}

	async startTwoFactor() {
		const result = await this.#saving.attempt(() => this.#workspace.account.startTwoFactor());
		this.twoFactorSecret = result?.secret ?? '';
		return result !== null;
	}

	async setTwoFactor(enabled: boolean) {
		const codes = await this.#saving.attempt(
			() =>
				this.#workspace.account.setTwoFactor({ enabled, code: this.twoFactorCode, password: this.twoFactorPassword }),
			enabled ? 'ui.ws.settings.two_factor_enabled' : 'ui.ws.settings.two_factor_disabled',
		);
		if (codes === null) return false;
		this.recoveryCodes = codes;
		this.twoFactorSecret = '';
		this.twoFactorCode = '';
		this.twoFactorPassword = '';
		await this.#workspace.session.refresh();
		return true;
	}

	async revoke(id: SessionId) {
		await this.#workspace.run(() => this.#workspace.account.revokeSession(id), {
			success: 'ui.ws.settings.session_revoked',
		});
	}
}

export class BillingModel {
	#workspace: Workspace;
	#saving: SettingsSubmission;
	readonly history: Resource<PlatformInvoice[]>;
	cycle = $state<'monthly' | 'yearly'>('monthly');
	cardNumber = $state('');
	cardExpires = $state('');

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.#saving = new SettingsSubmission(workspace);
		const billing = workspace.account.billing;
		this.history = new Resource(workspace.db, ['tenants'], () =>
			billing.kind === 'in_app' ? billing.history() : Promise.resolve([]),
		);
		this.cycle = workspace.session.tenant?.billingCycle ?? 'monthly';
	}

	get busy() {
		return this.#saving.busy;
	}

	get fields() {
		return this.#saving.fields;
	}

	set fields(fields: { [field: string]: string }) {
		this.#saving.fields = fields;
	}

	/** Plan, card and invoices live on the payment provider's pages; the app only opens them. */
	get hostedBilling() {
		return this.#workspace.account.billing.kind === 'hosted';
	}

	async openBilling(input?: BillingSelection) {
		const billing = this.#workspace.account.billing;
		if (billing.kind !== 'hosted') return;
		const result = await this.#saving.attempt(() => billing.link(input));
		if (result) this.#workspace.platform.files.open(result.url, 'current-tab');
	}

	async choosePlan(plan: PlanCode) {
		const billing = this.#workspace.account.billing;
		if (billing.kind === 'hosted') return this.openBilling({ plan, cycle: this.cycle });
		const saved = await this.#saving.attempt(() => billing.changePlan(plan, this.cycle), 'ui.ws.billing.plan_changed');
		if (saved) await this.#workspace.session.refresh();
	}

	/** One of the steps only in-app billing has; with hosted billing the page does not offer them. */
	async #inApp(step: (billing: InAppBilling) => Promise<Tenant>, success: string) {
		const billing = this.#workspace.account.billing;
		if (billing.kind !== 'in_app') return null;
		const saved = await this.#saving.attempt(() => step(billing), success);
		if (saved) await this.#workspace.session.refresh();
		return saved;
	}

	async toggleModule(module: ModuleKey, enabled: boolean) {
		const tenant = this.#workspace.session.tenant!;
		const enabledModules = enabled
			? [...new Set([...tenant.enabledModules, module])]
			: tenant.enabledModules.filter((candidate) => candidate !== module);
		const saved = await this.#saving.attempt(
			() => this.#workspace.account.updateTenant({ enabledModules }),
			enabled ? 'ui.ws.billing.module_enabled' : 'ui.ws.billing.module_disabled',
		);
		if (saved) await this.#workspace.session.refresh();
	}

	async savePaymentMethod(): Promise<boolean> {
		const saved = await this.#inApp(
			(billing) => billing.updatePaymentMethod({ number: this.cardNumber, expires: this.cardExpires }),
			'ui.ws.billing.card_saved',
		);
		if (saved) {
			this.cardNumber = '';
			this.cardExpires = '';
		}
		return saved !== null;
	}

	async cancel() {
		await this.#inApp((billing) => billing.cancelSubscription(), 'ui.ws.billing.cancelled');
	}

	async resume() {
		await this.#inApp((billing) => billing.resumeSubscription(), 'ui.ws.billing.resumed');
	}
}

export class PrivacyModel {
	#workspace: Workspace;
	#saving: SettingsSubmission;
	password = $state('');

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.#saving = new SettingsSubmission(workspace);
	}

	get busy() {
		return this.#saving.busy;
	}

	get fields() {
		return this.#saving.fields;
	}

	set fields(fields: { [field: string]: string }) {
		this.#saving.fields = fields;
	}

	async exportData() {
		const data = await this.#saving.attempt(async () => {
			const exported = await this.#workspace.api.exportTenantData(await this.#workspace.account.exportTenantData());
			const finance = this.#workspace.session.can('finance.read') ? await this.#workspace.bankImports.exportAll() : {};
			return { ...exported, ...finance };
		}, 'ui.ws.privacy.exported');
		if (!data) return;
		this.#workspace.platform.files.save(
			new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
			`clinks-export-${new Date().toISOString().slice(0, 10)}.json`,
		);
	}

	/** Whether the account can be deleted right here; otherwise the page says how to ask for it. */
	get canDelete() {
		return this.#workspace.account.deleteAccount !== null;
	}

	async deleteAccount(): Promise<boolean> {
		const remove = this.#workspace.account.deleteAccount;
		if (!remove) return false;
		const ok = await this.#saving.attempt(() => remove(this.password), 'ui.ws.privacy.deleted');
		if (ok !== null) await this.#workspace.session.signOut();
		return ok !== null;
	}
}

/** The invoice settings with one field changed: `invoice.<setting>` or `reminder.<level index>.<days|fee|text>`. */
function invoiceSettingsWith(previous: InvoiceSettings, key: string, value: string): InvoiceSettings {
	const [scope, first, second] = key.split('.');
	if (scope === 'reminder') {
		const index = Number(first);
		const reminders = previous.reminders.map((step, at) => {
			if (at !== index) return step;
			if (second === 'days') return { ...step, days: Number(value) };
			if (second === 'fee') return { ...step, fee: parseChf(value) ?? step.fee };
			return { ...step, text: value.trim() };
		});
		return { ...previous, reminders };
	}
	if (first === 'paymentTermDays') return { ...previous, paymentTermDays: Number(value) };
	if (first === 'defaultInterest') return { ...previous, defaultInterest: value === 'on' };
	return { ...previous, [first]: value };
}
