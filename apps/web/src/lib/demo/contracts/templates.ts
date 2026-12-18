import { DemoBookingStore } from '../booking-state.ts';
import { contractScopes } from '@clinks/domain/contracts';
import { newId } from '@clinks/domain/ids';
import { contractStarterTemplates } from '@clinks/domain/contract-starters';
import {
	templateInput,
	versionInput,
	templatePatch,
	templateDto,
	templateDetail,
	versionDto,
} from '@clinks/contracts/contracts';
import type { ContractRepos, VersionCreate } from '../../data/contracts/repositories.ts';
import { ContractDemoStore } from './store.ts';
const baseKey = (id: string) => 'clinks.demo.contract-base.clean.' + id;
async function cleanBase(file: Blob) {
	const { sanitizeBasePdf } = await import('@clinks/contract-pdf/overlay');
	const bytes = new Uint8Array(await file.arrayBuffer());
	const base = await sanitizeBasePdf(bytes);
	const { sha256 } = await import('@clinks/contract-pdf/pdf-input');
	return {
		file: new Blob([new Uint8Array(base.bytes)], { type: 'application/pdf' }),
		pageCount: base.pageCount,
		sha256: await sha256(base.bytes),
		sourceHash: await sha256(bytes),
	};
}
export function demoTemplates(store: ContractDemoStore): ContractRepos['contractTemplatesRepo'] {
	const api: ContractRepos['contractTemplatesRepo'] = {
		list: async (scope) => {
			const { tenantId } = store.caller();
			return store
				.read()
				.templates.filter(
					(r) => r.tenantId === tenantId && !r.archived && store.can(r.scope, 'read') && (!scope || r.scope === scope),
				)
				.map((r) => templateDto.parse({ ...r, starterKey: r.seed?.split(':')[0] }));
		},
		get: async (id) => {
			const t = store.template(store.read(), id, 'read');
			const cancellationHours =
				t.scope === 'physio'
					? new DemoBookingStore(store.storage).read(t.tenantId)?.settings.cancellationCutoffHours
					: undefined;
			return templateDetail.parse({ ...t, starterKey: t.seed?.split(':')[0], cancellationHours });
		},
		create: async (input) => {
			const data = store.read(),
				{ tenantId } = store.caller();
			store.check(input.scope, 'write');
			const meta = templateInput.parse(input);
			const id = store.receipt(data, 'template', input.requestId, JSON.stringify(meta), () => {
				const id = newId<string>();
				data.templates.push({
					...meta,
					id,
					tenantId,
					revision: 1,
					archived: false,
					currentVersionId: null,
					currentVersionNumber: null,
					version: null,
					versions: [],
				});
				return id;
			});
			store.write(data);
			return templateDto.parse(store.template(data, id, 'write'));
		},
		patch: async (id, input) => {
			const data = store.read(),
				t = store.template(data, id, 'write'),
				patch = templatePatch.parse(input);
			const { revision, ...detail } = patch;
			const unchanged = Object.entries(detail).every(([key, value]) => t[key as keyof typeof t] === value);
			if (unchanged && (revision === t.revision || revision === t.revision - 1)) return templateDto.parse(t);
			if (t.revision !== revision) throw store.error('conflict');
			Object.assign(t, patch, { revision: t.revision + 1 });
			store.write(data);
			return templateDto.parse(t);
		},
		archive: async (id) => {
			const data = store.read(),
				t = store.template(data, id, 'write');
			t.archived = true;
			store.write(data);
		},
		version: async (id, input: VersionCreate, file?: Blob) => {
			const { tenantId, userId } = store.caller();
			store.template(store.read(), id, 'write');
			const parsed = versionInput.parse(input);
			const base = file ? await cleanBase(file) : null;
			const fingerprint = JSON.stringify([parsed, base?.sourceHash]),
				versionId = newId<string>();
			if (base) await store.files.put(baseKey(versionId), base.file);
			try {
				const actor = store.caller();
				if (tenantId !== actor.tenantId || userId !== actor.userId) throw store.error('forbidden');
				const s = store.read(),
					t = store.template(s, id, 'write');
				if (
					t.archived ||
					(t.kind === 'pdf_overlay') !== !!base ||
					!!base === !!parsed.documentJson ||
					parsed.fields.some(
						(f) => !!f.overlay !== !!base || (base && f.overlay && f.overlay.pageIndex >= base.pageCount),
					)
				)
					throw store.error('validation');
				const savedId = store.receipt(s, 'version:' + id, input.requestId, fingerprint, () => {
					const version = versionDto.parse({
						...parsed,
						id: versionId,
						templateId: id,
						versionNumber: t.versions.length + 1,
						basePdfPageCount: base?.pageCount ?? null,
						basePdfSha256: base?.sha256 ?? null,
					});
					t.version = version;
					t.versions.push(version);
					t.currentVersionId = version.id;
					t.currentVersionNumber = version.versionNumber;
					t.revision++;
					return version.id;
				});
				store.write(s);
				if (file && savedId !== versionId) await store.files.remove(baseKey(versionId));
				return t.versions.find((v) => v.id === savedId)!;
			} catch (error) {
				if (file && !store.read().templates.some((t) => t.versions.some((v) => v.id === versionId)))
					await store.files.remove(baseKey(versionId));
				throw error;
			}
		},
		basePdf: async (id, version) => {
			const t = store.template(store.read(), id, 'read');
			if (!t.versions.some((v) => v.id === version)) throw store.error();
			return baseFromDemo(store, version);
		},
		importWord: async (file) => {
			store.caller();
			if (!contractScopes.some((s) => store.can(s, 'write'))) throw store.error('forbidden');
			return (await import('@clinks/contract-pdf/word')).importDocxToTiptap(new Uint8Array(await file.arrayBuffer()));
		},
		seed: async (selection) => {
			let created = 0;
			const { tenantId } = store.caller();
			const state = store.read();
			if (!contractScopes.some((s) => store.can(s, 'write'))) throw store.error('forbidden');
			for (const starter of contractStarterTemplates) {
				if (selection && (starter.locale !== selection.locale || !selection.keys.includes(starter.key))) continue;
				const seed = starter.key + ':' + starter.locale;
				if (
					!store.can(starter.scope, 'write') ||
					state.templates.some((t) => t.tenantId === tenantId && t.seed === seed)
				)
					continue;
				const id = newId<string>();
				const version = versionDto.parse({
					...starter,
					id: newId(),
					templateId: id,
					versionNumber: 1,
					basePdfPageCount: null,
					basePdfSha256: null,
				});
				created++;
				state.templates.push({
					...templateInput.parse({ ...starter, kind: 'editor' }),
					id,
					tenantId,
					seed,
					revision: 2,
					archived: false,
					currentVersionId: version.id,
					currentVersionNumber: 1,
					version,
					versions: [version],
				});
			}
			store.write(state);
			return { created };
		},
	};
	return api;
}
export async function baseFromDemo(store: ContractDemoStore, version: string) {
	const file = await store.files.get(baseKey(version));
	if (file) return file;
	const original = await store.files.get('clinks.demo.contract-base.' + version);
	if (!original) throw store.error();
	return (await cleanBase(original)).file;
}
