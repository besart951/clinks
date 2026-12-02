import { receiptUncertain } from '#lib/data/contracts/repositories';
import { contractLogo } from '#lib/data/contracts/logo';
import { newId } from '@clinks/domain/ids';
import {
	contractTextDocument,
	resolveContractPlaceholders,
	type ContractFieldType,
	type ContractFieldDefinition,
	type ContractScope,
	type ContractPlaceholderContext,
} from '@clinks/domain/contracts';
import { templateInput, versionInput, type TemplateInput, type VersionInput } from '@clinks/contracts/contracts';
import type { Workspace } from '#lib/workspace.svelte';
import type { TemplateDetail } from '#lib/data/contracts/repositories';
import { fieldLabel } from './access';
import { newOverlay } from './overlay';
export class Studio {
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
		readonly ws: Workspace,
		scope: ContractScope,
		original?: TemplateDetail,
		duplicate = false,
	) {
		this.meta = original ? templateInput.parse(original) : { ...this.meta, scope, title: '' };
		const recipient = {
			key: 'recipient',
			kind: 'external' as const,
			label: ws.t('ui.ws.contract.role_external'),
			order: 1,
			required: true,
		};
		const signature = {
			id: newId<string>(),
			type: 'signature' as const,
			roleKey: recipient.key,
			label: ws.t(fieldLabel('signature')),
			required: true,
		};
		this.version = original?.version
			? versionInput.parse(original.version)
			: { documentJson: contractTextDocument(''), fields: [signature], signerRoles: [recipient] };
		if (original && !duplicate) {
			this.savedId = original.id;
			this.revision = original.revision;
		}
	}
	async loadBase(original: TemplateDetail | undefined) {
		if (original?.kind === 'pdf_overlay' && original.currentVersionId)
			await this.run(async () => {
				this.file = await this.ws.contractTemplatesRepo.basePdf(original.id, original.currentVersionId!);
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
			label: this.ws.t(fieldLabel(kind)),
			required: true,
			...(position ? { overlay: newOverlay(position.page, position.x, position.y) } : {}),
		};
		this.version.fields.push(field);
		this.selected = field.id;
		return field;
	}
	async run<T>(work: () => Promise<T>) {
		if (this.busy) return;
		this.error = '';
		this.busy = true;
		try {
			return await work();
		} catch (e) {
			this.error = e instanceof Error && /^error\./.test(e.message) ? this.ws.t(e.message) : this.ws.message(e);
		} finally {
			this.busy = false;
		}
	}
	async importWord(file: File) {
		await this.run(async () => {
			const r = await this.ws.contractTemplatesRepo.importWord(file);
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
			this.epoch++;
		});
	}
	sample() {
		const context: ContractPlaceholderContext = {
			'practice.name': this.ws.session.tenant?.name ?? '',
			'party.firstName': 'Léa',
			'party.lastName': 'Muster',
			'party.email': 'lea@example.invalid',
			'party.address': 'Musterstrasse 1, 8000 Zürich',
			'issuer.name': this.ws.session.displayName,
			'issue.date': this.ws.i18n.date(new Date().toISOString()),
		};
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
				logo: a.showLogo ? contractLogo(this.ws.session.tenant?.logoDataUrl) : undefined,
				margin: Number(a.margin ?? 48),
				header: String(a.header ?? ''),
				footer: a.footer !== false,
			},
		};
		if (this.meta.kind === 'pdf_overlay' && !this.file) throw Error(this.ws.t('ui.ws.contract.no_base'));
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
				this.error = this.ws.t('ui.ws.contract.invalid');
				return false;
			}
			const repo = this.ws.contractTemplatesRepo;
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
			} catch (error) {
				this.uncertain = receiptUncertain(error);
				if (this.uncertain) {
					this.error = this.ws.t('ui.ws.contract.retry_save');
					return false;
				}
				this.versionStarted = false;
				throw error;
			}
			return true;
		});
	}
}
