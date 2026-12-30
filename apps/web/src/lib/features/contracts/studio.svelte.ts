import { previewPdf, sampleDocument, type StudioDisplay } from './studio-preview.ts';
import type { TemplateDetail } from '#lib/data/contracts/repositories';
import type { ScopedSource } from '#lib/data/session-scope.ts';
import { StudioPublication } from './studio-publication.svelte.ts';
import type { Workspace } from '#lib/workspace-context.ts';
import { templateInput, versionInput, type TemplateInput, type VersionInput } from '@clinks/contracts/contracts';
import {
	contractTextDocument,
	linkContractPlaceholders,
	type ContractFieldDefinition,
	type ContractFieldType,
	type ContractScope,
} from '@clinks/domain/contracts';
import { newId } from '@clinks/domain/ids';
import { fieldLabel } from './access';
import { newOverlay } from './overlay';

type StudioContext = StudioDisplay &
	ScopedSource &
	Pick<Workspace, 'message'> & {
		readonly contractTemplatesRepo: Pick<
			Workspace['contractTemplatesRepo'],
			'basePdf' | 'create' | 'get' | 'importWord' | 'patch' | 'version'
		>;
	};
/** The inspector's tabs beside the document. */
export const studioTabs = ['signers', 'fields', 'layout'] as const;
export type StudioTab = (typeof studioTabs)[number];
/** Editing the template, or reading it filled with sample data. */
export type StudioMode = 'edit' | 'preview';

export class Studio {
	tab = $state<StudioTab>('signers');
	mode = $state<StudioMode>('edit');
	/** What was last saved (or loaded), to tell unsaved changes apart. */
	#baseline = $state('');
	#fileRevision = $state(0);
	meta = $state<TemplateInput>(templateInput.parse({ scope: 'general', kind: 'editor', title: '–' }));
	version = $state<VersionInput>({ documentJson: contractTextDocument(''), signerRoles: [], fields: [] });
	selected = $state('');
	file = $state.raw<Blob | null>(null);
	warnings = $state<string[]>([]);
	error = $state('');
	busy = $state(false);
	readonly #publication: StudioPublication;
	get uncertain() {
		return this.#publication.uncertain;
	}
	epoch = $state(0);
	constructor(
		private readonly workspace: StudioContext,
		scope: ContractScope,
		original?: TemplateDetail,
		duplicate = false,
	) {
		this.#publication = new StudioPublication(
			workspace,
			workspace.contractTemplatesRepo,
			duplicate ? undefined : original,
		);
		this.meta = original ? templateInput.parse(original) : { ...this.meta, scope, title: '' };
		const recipient = {
			key: 'recipient',
			kind: 'external' as const,
			label: workspace.t('ui.ws.contract.role_external'),
			order: 1,
			required: true,
		};
		const signature = {
			id: newId<string>(),
			type: 'signature' as const,
			roleKey: recipient.key,
			label: workspace.t(fieldLabel('signature')),
			required: true,
		};
		const version = original?.version
			? versionInput.parse(original.version)
			: { documentJson: contractTextDocument(''), fields: [signature], signerRoles: [recipient] };
		this.version = {
			...version,
			documentJson: version.documentJson && linkContractPlaceholders(version.documentJson),
		};
		if (original && !duplicate) {
			this.#baseline = this.#snapshot();
		}
	}
	#snapshot() {
		return JSON.stringify([this.meta, this.version, this.#fileRevision]);
	}
	/** Unsaved changes: a new template always has some until it is saved. */
	get dirty() {
		return this.#snapshot() !== this.#baseline;
	}
	get isNew() {
		return this.#publication.isNew;
	}
	/** The colour of a signer (and their fields) in the document and the inspector. */
	toneOf(roleKey: string) {
		return (
			Math.max(
				0,
				this.version.signerRoles.findIndex((r) => r.key === roleKey),
			) % 4
		);
	}
	fieldsOf(roleKey: string) {
		return this.version.fields.filter((f) => f.roleKey === roleKey);
	}
	/** Selects a field and shows its settings. */
	select(id: string) {
		this.selected = id;
		if (id) this.tab = 'fields';
	}
	addSigner(label: string) {
		const key = newId<string>();
		this.version.signerRoles.push({
			key,
			label,
			kind: 'practice',
			order: this.version.signerRoles.length + 1,
			required: true,
		});
		return key;
	}
	/** Moves a signer one place up or down and renumbers the signing order. */
	moveSigner(key: string, step: -1 | 1) {
		const roles = [...this.version.signerRoles].sort((a, b) => a.order - b.order);
		const index = roles.findIndex((r) => r.key === key);
		const target = index + step;
		if (index < 0 || target < 0 || target >= roles.length) return;
		[roles[index], roles[target]] = [roles[target], roles[index]];
		this.version.signerRoles = roles.map((r, i) => ({ ...r, order: i + 1 }));
	}
	async loadBase(original: TemplateDetail | undefined) {
		if (original?.kind === 'pdf_overlay' && original.currentVersionId)
			await this.run(async () => {
				this.file = await this.workspace.contractTemplatesRepo.basePdf(original.id, original.currentVersionId!);
			});
	}
	get field() {
		return this.version.fields.find((f) => f.id === this.selected);
	}
	add(kind: ContractFieldType, roleKey: string, position?: { page: number; x: number; y: number }) {
		const field: ContractFieldDefinition = {
			id: newId(),
			type: kind,
			roleKey,
			label: this.workspace.t(fieldLabel(kind)),
			required: true,
			...(position ? { overlay: newOverlay(position.page, position.x, position.y) } : {}),
		};
		this.version.fields.push(field);
		this.select(field.id);
		return field;
	}
	async run<T>(work: () => Promise<T>) {
		if (this.busy) return;
		this.error = '';
		this.busy = true;
		try {
			return await work();
		} catch (e) {
			this.error =
				e instanceof Error && /^error\./.test(e.message) ? this.workspace.t(e.message) : this.workspace.message(e);
		} finally {
			this.busy = false;
		}
	}
	async importWord(file: File) {
		await this.run(async () => {
			const r = await this.workspace.contractTemplatesRepo.importWord(file);
			this.version.documentJson = r.documentJson;
			this.warnings = r.warnings;
			this.epoch++;
		});
	}
	async choosePdf(file: File) {
		await this.run(async () => {
			await (
				await import('@clinks/contract-pdf/pdf-input')
			).validateUploadedBasePdf(new Uint8Array(await file.arrayBuffer()));
			this.file = file;
			this.#fileRevision++;
			this.epoch++;
		});
	}
	sample() {
		return sampleDocument(this.workspace, this.version);
	}
	preview() {
		return previewPdf(this.workspace, $state.snapshot(this.meta), $state.snapshot(this.version), this.file);
	}
	async save() {
		return this.run(async () => {
			try {
				const stamp = await this.#publication.save(
					$state.snapshot(this.meta),
					$state.snapshot(this.version),
					this.file,
					this.#snapshot(),
				);
				if (stamp === null) {
					this.error = this.workspace.t('ui.ws.contract.invalid');
					return false;
				}
				this.#baseline = stamp;
				return true;
			} catch (error) {
				if (!this.uncertain) throw error;
				this.error = this.workspace.t('ui.ws.contract.retry_save');
				return false;
			}
		});
	}
}
