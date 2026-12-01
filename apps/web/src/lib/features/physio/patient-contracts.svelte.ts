import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import type { ContractContent, ContractTemplate, PatientContract } from '@clinks/contracts/physio-contracts';
import { receiptUncertain } from '../../data/physio-contracts';
import { Resource } from '../../state/resource.svelte';
import type { Workspace } from '../../workspace.svelte';

interface Editor {
	kind: 'agreement' | 'template';
	original?: ContractTemplate;
	source: string;
	text: ContractContent;
	attempt?: ContractContent & { requestId: string };
}

export class PatientContractsModel {
	readonly list: Resource<PatientContract[]>;
	readonly templates: Resource<ContractTemplate[]>;
	draft = $state<Editor | null>(null);
	link = $state<{ id: string; url: string } | null>(null);
	busy = $state(false);
	error = $state('');
	constructor(
		private readonly workspace: Workspace,
		private readonly patientId: string,
	) {
		this.list = new Resource(workspace.db, [], () => workspace.physioContracts.list(patientId));
		this.templates = new Resource(workspace.db, [], () => workspace.physioContracts.templates());
	}

	connect() {
		const disconnect = this.list.connect();
		const refresh = () => {
			if (document.visibilityState === 'visible') void this.list.reload(true);
		};
		window.addEventListener('focus', refresh);
		const timer = window.setInterval(() => {
			if (this.list.data?.some((row) => row.status === 'pending')) refresh();
		}, 30_000);
		return () => {
			disconnect();
			window.removeEventListener('focus', refresh);
			clearInterval(timer);
		};
	}

	open(kind: Editor['kind'], original?: ContractTemplate) {
		this.error = '';
		this.draft = { kind, original, source: '', text: { title: original?.title ?? '', body: original?.body ?? '' } };
		if (kind === 'agreement') void this.templates.reload(true);
	}

	useTemplate(id: string) {
		if (!this.draft || this.draft.attempt || this.busy) return;
		const template = this.templates.data?.find((row) => row.id === id);
		this.draft.source = id;
		this.draft.text = { title: template?.title ?? '', body: template?.body ?? '' };
	}

	async save() {
		const draft = this.draft;
		if (!draft || this.busy) return;
		const { title, body } = draft.attempt ?? draft.text;
		const text = { title: title.trim(), body: body.trim() };
		if (!text.title || !text.body) {
			this.error = this.workspace.t('ui.ws.physio_contract.text_required');
			return;
		}
		const retry = !!draft.attempt;
		draft.attempt ??= { ...text, requestId: crypto.randomUUID() };
		const { requestId } = draft.attempt;
		this.busy = true;
		this.error = '';
		try {
			if (draft.kind === 'template') {
				await this.workspace.physioContracts.saveTemplate(text, requestId, draft.original);
				await this.templates.reload(true);
			} else {
				const { contract, token } = await this.workspace.physioContracts.issue(this.patientId, text, requestId);
				this.link = { id: contract.id, url: webLink(location.href, publicRoutes.physioSign(token)) };
				this.list.patch((rows) => [contract, ...rows.filter((row) => row.id !== contract.id)]);
				await this.list.reload(true);
			}
			this.draft = null;
		} catch (error) {
			if (receiptUncertain(error)) {
				this.error = this.workspace.t('ui.ws.physio_contract.retry_save');
			} else {
				if (!retry) draft.attempt = undefined;
				this.error = this.workspace.message(error);
			}
		} finally {
			this.busy = false;
		}
	}

	async revoke(row: PatientContract) {
		await this.workspace.run(async () => {
			await this.workspace.physioContracts.revoke(row.id);
			if (this.link?.id === row.id) this.link = null;
			await this.list.reload();
		});
	}

	async retire(template: ContractTemplate) {
		await this.workspace.run(async () => {
			await this.workspace.physioContracts.removeTemplate(template.id);
			await this.templates.reload();
		});
	}
}
