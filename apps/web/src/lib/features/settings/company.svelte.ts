import type { InlineFieldSpec } from '@clinks/ui/kit/inline-edit';
import { isQrIban, isValidSwissIban } from '@clinks/domain/qr-bill';
import { addressField, readAddress } from '../address/address-field.ts';
import { statutoryInterestRate, type InvoiceSettings } from '@clinks/domain/invoicing';
import type { Tenant } from '@clinks/domain/tenancy';
import type { Workspace } from '../../workspace-context.ts';
import { maxDocumentBytes } from '@clinks/contracts/workspace-schemas';

type CompanyContext = Pick<Workspace, 'run' | 't'> & {
	readonly notify: Pick<Workspace['notify'], 'error'>;
	readonly account: Pick<Workspace['account'], 'updateTenant'>;
	readonly i18n: Pick<Workspace['i18n'], 'money' | 'percent'>;
	readonly platform: Pick<Workspace['platform'], 'files'>;
	readonly session: Pick<Workspace['session'], 'refresh' | 'tenant'>;
};

/** Company settings edited in place: every row saves on its own, with undo. */
export class CompanySettingsModel {
	#workspace: CompanyContext;

	constructor(workspace: CompanyContext) {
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
			}),
			{
				key: 'vatNumber',
				label: t('ui.ws.settings.vat_number'),
				value: tenant.vatNumber,
				copyValue: () => tenant.vatNumber,
				mono: true,
			},
			{
				key: 'iban',
				label: t('ui.ws.settings.iban'),
				value: tenant.iban,
				copyValue: () => tenant.iban,
				kind: 'iban',
				validate: (value) =>
					value === '' || (isValidSwissIban(value) && !isQrIban(value)) ? null : t('ui.ws.settings.iban_invalid'),
			},
			{
				key: 'qrIban',
				label: t('ui.ws.settings.qr_iban'),
				value: tenant.qrIban,
				copyValue: () => tenant.qrIban,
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

	/** «3 Stufen · je 10 Tage · ohne Gebühr · ohne Verzugszins»: the reminders at a glance, before «Anpassen». */
	reminderSummary(settings: InvoiceSettings): string {
		const t = (key: string, params?: { [name: string]: string | number }) => this.#workspace.t(key, params);
		const { reminders } = settings;
		const same = <T>(values: T[]) => values.every((value) => value === values[0]);
		const days = reminders.map((step) => step.days);
		const fees = reminders.map((step) => step.fee);
		const money = (fee: number) => this.#workspace.i18n.money(fee);
		return [
			reminders.length === 1
				? t('ui.ws.settings.reminder_levels_one')
				: t('ui.ws.settings.reminder_levels', { count: reminders.length }),
			same(days)
				? t('ui.ws.settings.reminder_days_same', { days: days[0] ?? 0 })
				: t('ui.ws.settings.reminder_days_each', { days: days.join(' · ') }),
			fees.every((fee) => fee === 0)
				? t('ui.ws.settings.reminder_fee_none')
				: same(fees)
					? t('ui.ws.settings.reminder_fee_same', { fee: money(fees[0]) })
					: t('ui.ws.settings.reminder_fee_each', { fees: fees.map(money).join(' · ') }),
			settings.defaultInterest
				? t('ui.ws.settings.reminder_interest_on', {
						rate: `${this.#workspace.i18n.percent(settings.interestRate ?? statutoryInterestRate)}`,
					})
				: t('ui.ws.settings.reminder_interest_off'),
		].join(' · ');
	}

	/** The reminder levels and the interest belong together: saved as one group, with undo. */
	saveReminders(change: Pick<InvoiceSettings, 'reminders' | 'defaultInterest' | 'interestRate'>) {
		const tenant = this.#workspace.session.tenant!;
		const previous = $state.snapshot(tenant.invoiceSettings) as Tenant['invoiceSettings'];
		return this.#apply(
			{ invoiceSettings: { ...previous, ...change } },
			{ invoiceSettings: previous },
			this.#workspace.t('ui.ws.settings.reminders'),
		);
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
		if (field.key.startsWith('invoice.')) {
			// A plain copy: the session's tenant is reactive state, which storage cannot clone.
			const previous = $state.snapshot(tenant.invoiceSettings) as Tenant['invoiceSettings'];
			const invoiceSettings = invoiceSettingsWith(previous, field.key, value);
			return this.#apply({ invoiceSettings }, { invoiceSettings: previous }, field.label);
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
		if (file.size > maxDocumentBytes) {
			this.#workspace.notify.error(this.#workspace.t('error.ws.file_too_large'));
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

	/** Whether everyone in the tenant needs two-factor sign-in; the API refuses it to someone without their own. */
	requireTwoFactor(on: boolean) {
		return this.#apply(
			{ requireTwoFactor: on },
			{ requireTwoFactor: !on },
			this.#workspace.t('ui.ws.team.require_two_factor'),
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

/** The invoice settings with one field changed: `invoice.<setting>` or `reminder.<level index>.<days|fee|text>`. */
function invoiceSettingsWith(previous: InvoiceSettings, key: string, value: string): InvoiceSettings {
	const first = key.split('.')[1];
	if (first === 'paymentTermDays') return { ...previous, paymentTermDays: Number(value) };
	return { ...previous, [first]: value };
}
