import { versionDto, versionInput } from '@clinks/contracts/contracts';
import { acceptsVersion } from '@clinks/domain/contracts';
import { newId } from '@clinks/domain/ids';
import type { VersionCreate } from '../../data/contracts/repositories.ts';
import type { ContractDemoStore } from './store.ts';
import { cleanBase, baseKey } from './template-pdfs.ts';

/** Persist the blob before the metadata. A retry or rejected write discards only its own temporary file. */
export async function publishTemplate(store: ContractDemoStore, id: string, input: VersionCreate, file?: Blob) {
	const actor = store.caller();
	const template = store.template(store.read(), id, 'write');
	if (template.archived) throw store.error('conflict');
	const parsed = versionInput.parse(input);
	if ((template.kind === 'pdf_overlay') !== !!file) throw store.error('validation');
	const base = file
		? await cleanBase(file).catch(() => {
				throw store.error('validation', 'error.ws.contract_base_pdf_invalid');
			})
		: null;
	if (!acceptsVersion(template.kind, parsed, base?.pageCount ?? null)) throw store.error('validation');
	const versionId = newId<string>();
	if (base) await store.files.put(baseKey(versionId), base.file);
	let keep = false;
	try {
		store.requireCaller(actor);
		const state = store.read();
		const template = store.template(state, id, 'write');
		if (template.archived) throw store.error('conflict');
		const fingerprint = [parsed, base?.sourceHash];
		const saved = store.receipt(state, `version:${id}`, input.requestId, fingerprint, () => {
			if (parsed.expectedRevision !== undefined && parsed.expectedRevision !== template.revision)
				throw store.error('conflict');
			const version = versionDto.parse({
				...parsed,
				id: versionId,
				templateId: id,
				versionNumber: template.versions.length + 1,
				basePdfPageCount: base?.pageCount ?? null,
				basePdfSha256: base?.sha256 ?? null,
			});
			template.version = version;
			template.versions.push(version);
			template.currentVersionId = version.id;
			template.currentVersionNumber = version.versionNumber;
			template.revision++;
			return version.id;
		});
		const version = template.versions.find((v) => v.id === saved);
		if (!version) throw store.error('conflict');
		if (saved === versionId) {
			store.write(state);
			keep = true;
		}
		return version;
	} finally {
		if (base && !keep) await store.files.remove(baseKey(versionId));
	}
}
