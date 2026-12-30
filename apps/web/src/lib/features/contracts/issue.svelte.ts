import type { IssueRequest, Signature, TemplateDetail } from '#lib/data/contracts/repositories';
import { receiptUncertain } from '#lib/data/contracts/repositories';
import type { Workspace } from '#lib/workspace-context.ts';
import type { TemplateDto } from '@clinks/contracts/contracts';
import { contractStarterTemplates } from '@clinks/domain/contract-starters';
import type {
	ContractDocument,
	ContractFieldValues,
	ContractScope,
	ContractSignerRole,
} from '@clinks/domain/contracts';
import { completeContractTerms, requiredContractTerms, type ContractTerms } from '@clinks/domain/contracts';
import { newId } from '@clinks/domain/ids';
import { templatesWithDefaults } from './default-templates.ts';

type IssueContext = Pick<Workspace, 'message' | 'run' | 't'> & {
	readonly contractTemplatesRepo: Pick<Workspace['contractTemplatesRepo'], 'get' | 'list' | 'seed'>;
	readonly contractsRepo: Pick<Workspace['contractsRepo'], 'issue'>;
	readonly i18n: Pick<Workspace['i18n'], 'locale'>;
	readonly session: Pick<Workspace['session'], 'can' | 'displayName' | 'hasModule' | 'tenantId' | 'user'>;
	readonly userSignatureRepo: Pick<Workspace['userSignatureRepo'], 'get'>;
};
export type Recipient = { id: string; name: string; email?: string | null };
export class IssueModel {
	step = $state(1);
	terms = $state<ContractTerms>({});
	batch = $state<string[] | null>(null);
	templates = $state.raw<TemplateDto[]>([]);
	template = $state.raw<TemplateDetail | null>(null);
	working = $state(false);
	loading = $state(true);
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
		readonly workspace: IssueContext,
		readonly scope: ContractScope,
		readonly recipient: Recipient,
	) {}
	termKeys = $derived(requiredContractTerms(this.document));
	get values(): ContractTerms {
		return Object.fromEntries(this.termKeys.map((k) => [k, this.terms[k]?.trim() ?? '']));
	}
	checkTerms() {
		if (completeContractTerms(this.document, this.values)) {
			this.error = '';
			return true;
		}
		this.error = this.workspace.t('ui.ws.contract.terms_check');
		this.step = 2;
		return false;
	}
	togglePackage() {
		if (this.batch) {
			this.batch = null;
			return;
		}
		const locale = this.workspace.i18n.locale;
		const recommended = contractStarterTemplates.filter(
			(t) => t.scope === this.scope && t.recommended && t.locale === locale,
		);
		this.batch = recommended.flatMap((t) =>
			this.templates.filter((r) => r.locale === locale && r.starterKey === t.key).map((r) => r.id),
		);
	}
	async review() {
		if (this.batch) {
			if (!this.batch.length) {
				this.error = this.workspace.t('ui.ws.contract.select_template');
				return;
			}
			if (this.templateId !== this.batch[0] || !this.template) await this.select(this.batch[0]);
		}
		if (this.template) {
			this.error = '';
			this.step = 2;
		}
	}
	async install() {
		const locale = this.workspace.i18n.locale === 'de-CH' ? 'de-CH' : 'en-US';
		const keys = contractStarterTemplates
			.filter((t) => t.scope === this.scope && t.locale === locale)
			.map((t) => t.key);
		if (!keys.length) return;
		await this.workspace.run(async () => {
			await this.workspace.contractTemplatesRepo.seed({ keys, locale });
			await this.start();
		});
	}
	async start(pending?: string[]) {
		this.loading = true;
		try {
			this.templates = (await templatesWithDefaults(this.workspace, this.scope)).filter((t) => !!t.currentVersionId);
			if (pending?.length) {
				this.batch = pending.filter((id) => this.templates.some((t) => t.id === id));
				await this.review();
			} else if (this.templates.length === 1) await this.select(this.templates[0].id);
		} catch (e) {
			this.error = this.workspace.message(e);
		} finally {
			this.loading = false;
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
			this.terms =
				t.cancellationHours === undefined ? {} : { 'booking.cancellationHours': String(t.cancellationHours) };
			this.place = '';
			this.useSaved = false;
			this.document = t.version?.documentJson ? structuredClone(t.version.documentJson) : null;
			this.signers = (t.version?.signerRoles ?? []).map((r, i, all) => {
				const primary = r.key !== 'representative' && i === all.findIndex((x) => x.kind === 'external');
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
		if (this.working || !this.template || !this.checkTerms()) return;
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
				...(this.termKeys.length ? { terms: this.values } : {}),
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
