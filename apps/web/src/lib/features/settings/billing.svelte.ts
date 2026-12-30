import type { ModuleKey, PlanCode } from '@clinks/domain/modules';
import type { Tenant } from '@clinks/domain/tenancy';
import type { BillingSelection, InAppBilling, PlatformInvoice } from '../../data/account.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { type FormFeedback, FormSubmission } from '../../state/form-submission.svelte.ts';

type BillingContext = FormFeedback &
	Pick<Workspace, 'changes'> & {
		readonly account: Pick<Workspace['account'], 'billing' | 'updateTenant'>;
		readonly platform: Pick<Workspace['platform'], 'files'>;
		readonly session: Pick<Workspace['session'], 'refresh' | 'tenant'>;
	};

export class BillingModel {
	#workspace: BillingContext;
	#saving: FormSubmission;
	readonly history: Resource<PlatformInvoice[]>;
	cycle = $state<'monthly' | 'yearly'>('monthly');
	cardNumber = $state('');
	cardExpires = $state('');

	constructor(workspace: BillingContext) {
		this.#workspace = workspace;
		this.#saving = new FormSubmission(workspace);
		const billing = workspace.account.billing;
		this.history = new Resource(workspace.changes, ['tenants'], () =>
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
