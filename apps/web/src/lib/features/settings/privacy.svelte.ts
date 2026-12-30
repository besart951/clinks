import type { Workspace } from '../../workspace-context.ts';
import { exportDestination, type ExportHost } from '../export/destination.ts';
import { type FormFeedback, FormSubmission } from '../../state/form-submission.svelte.ts';

type PrivacyContext = FormFeedback &
	ExportHost & {
		readonly account: Pick<Workspace['account'], 'deleteAccount' | 'exportTenantData'>;
		readonly api: Pick<Workspace['api'], 'exportTenantData'>;
		readonly bankImports: Pick<Workspace['bankImports'], 'exportAll'>;
		readonly session: Pick<Workspace['session'], 'can' | 'signOut'>;
	};

export class PrivacyModel {
	#workspace: PrivacyContext;
	#saving: FormSubmission;
	password = $state('');

	constructor(workspace: PrivacyContext) {
		this.#workspace = workspace;
		this.#saving = new FormSubmission(workspace);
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
		await this.#saving.attempt(async () => {
			const destination = exportDestination(this.#workspace);
			const account = await this.#workspace.account.exportTenantData();
			destination.check();
			const exported = await this.#workspace.api.exportTenantData(account);
			destination.check();
			const finance = this.#workspace.session.can('finance.read') ? await this.#workspace.bankImports.exportAll() : {};
			destination.save(
				new Blob([JSON.stringify({ ...exported, ...finance }, null, 2)], { type: 'application/json' }),
				`clinks-export-${new Date().toISOString().slice(0, 10)}.json`,
			);
		}, 'ui.ws.privacy.exported');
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
