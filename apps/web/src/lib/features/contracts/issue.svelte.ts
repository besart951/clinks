import { newId } from '@clinks/domain/ids';
import type {
	ContractDocument,
	ContractScope,
	ContractSignerRole,
	ContractFieldValues,
} from '@clinks/domain/contracts';
import type { TemplateDto } from '@clinks/contracts/contracts';
import type { Workspace } from '#lib/workspace.svelte';
import { receiptUncertain } from '#lib/data/contracts/repositories';
import type { TemplateDetail, IssueRequest, Signature } from '#lib/data/contracts/repositories';
export type Recipient = { id: string; name: string; email?: string | null };
export class IssueModel {
	step = $state(1);
	templates = $state.raw<TemplateDto[]>([]);
	template = $state.raw<TemplateDetail | null>(null);
	working = $state(false);
	error = $state('');
	templateId = $state('');
	signers = $state<IssueRequest['signers']>([]);
	document = $state<ContractDocument | null>(null);
	delivery = $state<IssueRequest['delivery']>('link');
	practice = $state(false);
	useSaved = $state(false);
	saved = $state.raw<Signature | null>(null);
	practiceValues = $state<ContractFieldValues>({});
	place = $state('');
	attempt = $state.raw<IssueRequest | null>(null);
	private seq = 0;
	constructor(
		readonly workspace: Workspace,
		readonly scope: ContractScope,
		readonly recipient: Recipient,
	) {}
	async start() {
		try {
			this.templates = (await this.workspace.contractTemplatesRepo.list(this.scope)).filter(
				(t) => !!t.currentVersionId,
			);
			if (this.templates.length === 1) await this.select(this.templates[0].id);
		} catch (e) {
			this.error = this.workspace.message(e);
		}
	}
	async select(id: string) {
		const seq = ++this.seq;
		this.template = null;
		this.templateId = id;
		this.error = '';
		if (!id) return;
		try {
			const t = await this.workspace.contractTemplatesRepo.get(id);
			if (seq !== this.seq) return;
			this.template = t;
			this.document = t.version?.documentJson ? structuredClone(t.version.documentJson) : null;
			this.signers = (t.version?.signerRoles ?? []).map((r, i, all) => {
				const primary = i === all.findIndex((x) => x.kind === 'external');
				return {
					roleKey: r.key,
					signerName: r.kind === 'practice' ? this.workspace.session.displayName : primary ? this.recipient.name : '',
					...(primary
						? { partyId: this.recipient.id, signerEmail: this.recipient.email || undefined }
						: r.kind === 'practice'
							? { userId: this.workspace.session.user?.id, signerEmail: this.workspace.session.user?.email }
							: {}),
				};
			});
			this.practice = false;
			this.practiceValues = {};
			this.saved = null;
			if (t.version?.signerRoles.some((r) => r.kind === 'practice')) {
				const saved = await this.workspace.userSignatureRepo.get();
				if (seq === this.seq) this.saved = saved;
			}
		} catch (e) {
			if (seq === this.seq) this.error = this.workspace.message(e);
		}
	}
	get role() {
		return this.template?.version?.signerRoles.find((r) => r.kind === 'practice');
	}
	roleFor(key: string) {
		return this.template?.version?.signerRoles.find((r) => r.key === key) as ContractSignerRole;
	}
	async issue() {
		if (this.working || !this.template) return;
		this.error = '';
		this.working = true;
		try {
			const signers = $state
				.snapshot(this.signers)
				.filter((r) => this.roleFor(r.roleKey).required || r.signerName.trim())
				.map((r) => ({ ...r, signerEmail: r.signerEmail?.trim() || undefined }));
			if (
				signers.some(
					(s) =>
						!s.signerName.trim() ||
						((this.delivery === 'email' || this.template?.requireOtp) &&
							this.roleFor(s.roleKey).kind === 'external' &&
							!s.signerEmail),
				)
			) {
				this.error = this.workspace.t('ui.ws.contract.invalid');
				this.step = 2;
				return;
			}
			const data: IssueRequest = {
				requestId: newId(),
				templateId: this.template.id,
				partyId: this.recipient.id,
				delivery: this.delivery,
				linkDocument: false,
				signers,
				...(this.template.kind === 'editor' && this.document
					? { documentJsonOverride: $state.snapshot(this.document) }
					: {}),
				...(this.practice && this.role
					? {
							practiceSignature: {
								roleKey: this.role.key,
								place: this.place,
								values: $state.snapshot(this.practiceValues),
								useSavedSignature: this.useSaved,
							},
						}
					: {}),
			};
			this.attempt ??= data;
			const result = await this.workspace.contractsRepo.issue(this.attempt);
			return result;
		} catch (e) {
			if (receiptUncertain(e)) {
				this.error = this.workspace.t('ui.ws.contract.retry_save');
			} else {
				this.attempt = null;
				this.error = this.workspace.message(e);
			}
		} finally {
			this.working = false;
		}
	}
}
