import { receiptUncertain } from '#lib/data/contracts/repositories';
import { contractLogo } from '#lib/data/contracts/logo';
import { newId } from '@clinks/domain/ids';
import {
	requiredContractTerms,
	contractTextDocument,
	linkContractPlaceholders,
	resolveContractPlaceholders,
	type ContractFieldType,
	type ContractFieldDefinition,
	type ContractScope,
	type ContractPlaceholderContext,
} from '@clinks/domain/contracts';
import { templateInput, versionInput, type TemplateInput, type VersionInput } from '@clinks/contracts/contracts';
import type { Workspace } from '#lib/workspace.svelte';
import type { TemplateDetail } from '#lib/data/contracts/repositories';
import { placeholderLabel } from './placeholders';
import { fieldLabel } from './access';
import { newOverlay } from './overlay';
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
	savedId: string | null = null;
	revision = 0;
	private createId = newId<string>();
	private versionId = newId<string>();
	uncertain = $state(false);
	private versionStarted = false;
	epoch = $state(0);
	constructor(
		readonly workspace: Workspace,
		scope: ContractScope,
		original?: TemplateDetail,
		duplicate = false,
	) {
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
			this.savedId = original.id;
			this.revision = original.revision;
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
		return !this.savedId;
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
		const context: ContractPlaceholderContext = {
			'practice.name': this.workspace.session.tenant?.name ?? '',
			'party.firstName': 'Léa',
			'party.lastName': 'Muster',
			'party.email': 'lea@example.invalid',
			'party.address': 'Musterstrasse 1, 8000 Zürich',
			'issuer.name': this.workspace.session.displayName,
			'issue.date': this.workspace.i18n.date(new Date().toISOString()),
		};
		for (const key of requiredContractTerms(this.version.documentJson))
			context[key] = '[' + placeholderLabel(this.workspace.t.bind(this.workspace), key) + ']';
		return resolveContractPlaceholders(this.version.documentJson ?? contractTextDocument(''), context);
	}
	async preview(): Promise<Blob> {
		const [{ renderEditorContractPdf, renderOverlayContractPdf }, { browserContractAssets }] = await Promise.all([
			import('@clinks/contract-pdf'),
			import('#lib/data/contract-pdf-assets'),
		]);
		const fonts = await browserContractAssets(),
			doc = this.sample(),
			a = doc.attrs ?? {};
		const input = {
			documentJson: doc,
			title: this.meta.title,
			locale: this.meta.locale,
			fields: $state.snapshot(this.version.fields),
			roleLabels: Object.fromEntries(this.version.signerRoles.map((r) => [r.key, r.label])),
			draft: true,
			layout: {
				logo: a.showLogo ? contractLogo(this.workspace.session.tenant?.logoDataUrl) : undefined,
				margin: Number(a.margin ?? 48),
				header: String(a.header ?? ''),
				footer: a.footer !== false,
			},
		};
		if (this.meta.kind === 'pdf_overlay' && !this.file) throw Error(this.workspace.t('ui.ws.contract.no_base'));
		const result =
			this.meta.kind === 'editor'
				? await renderEditorContractPdf(input, fonts)
				: await renderOverlayContractPdf(new Uint8Array(await this.file!.arrayBuffer()), input, fonts);
		return new Blob([new Uint8Array(result)], { type: 'application/pdf' });
	}
	async save() {
		return this.run(async () => {
			const meta = templateInput.safeParse($state.snapshot(this.meta));
			const data = versionInput.safeParse({
				...$state.snapshot(this.version),
				documentJson: this.meta.kind === 'editor' ? $state.snapshot(this.version.documentJson) : null,
			});
			if (!meta.success || !data.success || (this.meta.kind === 'pdf_overlay' && !this.file)) {
				this.error = this.workspace.t('ui.ws.contract.invalid');
				return false;
			}
			const repo = this.workspace.contractTemplatesRepo;
			try {
				if (!this.versionStarted) {
					const current = this.savedId
						? await repo.patch(this.savedId, { ...meta.data, revision: this.revision })
						: await repo.create({ ...meta.data, requestId: this.createId });
					this.savedId = current.id;
					this.revision = current.revision;
					this.versionStarted = true;
				}
				await repo.version(
					this.savedId!,
					{ ...data.data, requestId: this.versionId },
					this.meta.kind === 'pdf_overlay' ? (this.file ?? undefined) : undefined,
				);
				// The next save patches the template again (a new version may bump its revision) and adds a version.
				this.revision = (await repo.get(this.savedId!)).revision;
				this.versionId = newId<string>();
				this.versionStarted = false;
				this.#baseline = this.#snapshot();
			} catch (error) {
				this.uncertain = receiptUncertain(error);
				if (this.uncertain) {
					this.error = this.workspace.t('ui.ws.contract.retry_save');
					return false;
				}
				this.versionStarted = false;
				throw error;
			}
			return true;
		});
	}
}
