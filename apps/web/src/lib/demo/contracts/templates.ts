import { templateEdit } from '@clinks/domain/contracts';
import { newId } from '@clinks/domain/ids';
import { templateInput, templatePatch, templateDto, templateDetail } from '@clinks/contracts/contracts';
import type { ContractRepos } from '../../data/contracts/repositories.ts';
import type { ContractDemoStore } from './store.ts';
import { baseFromDemo } from './template-pdfs.ts';
import { publishTemplate } from './template-publication.ts';
import { requireEditor, installTemplates } from './template-starters.ts';
export function demoTemplates(
	store: ContractDemoStore,
	cancellationHoursFor: (tenantId: string) => number | undefined,
): ContractRepos['contractTemplatesRepo'] {
	return {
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
			const cancellationHours = t.scope === 'physio' ? cancellationHoursFor(t.tenantId) : undefined;
			return templateDetail.parse({ ...t, starterKey: t.seed?.split(':')[0], cancellationHours });
		},
		create: async (input) => {
			const data = store.read(),
				{ tenantId } = store.caller();
			store.check(input.scope, 'write');
			const meta = templateInput.parse(input);
			const id = store.receipt(data, 'template', input.requestId, meta, () => {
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
			const saved = store.template(data, id, 'write');
			if (saved.archived) throw store.error('conflict');
			store.write(data);
			return templateDto.parse(saved);
		},
		patch: async (id, input) => {
			const data = store.read(),
				t = store.template(data, id, 'write'),
				patch = templatePatch.parse(input);
			const edit = templateEdit(t, patch);
			if (edit.kind === 'conflict') throw store.error('conflict');
			if (edit.kind === 'update') {
				Object.assign(t, edit.values);
				store.write(data);
			}
			return templateDto.parse(t);
		},
		archive: async (id) => {
			const data = store.read(),
				t = store.template(data, id, 'write');
			if (t.archived) return;
			t.archived = true;
			t.revision++;
			store.write(data);
		},
		version: (id, input, file) => publishTemplate(store, id, input, file),
		basePdf: async (id, version) => {
			const actor = store.caller();
			const template = store.template(store.read(), id, 'read');
			if (!template.versions.some((v) => v.id === version)) throw store.error();
			const pdf = await baseFromDemo(store, version);
			store.requireCaller(actor);
			store.check(template.scope, 'read');
			return pdf;
		},
		importWord: async (file) => {
			const actor = store.caller();
			requireEditor(store);
			if (file.size > 10 * 1024 * 1024) throw store.error('validation');
			const importer = await import('@clinks/contract-pdf/word');
			const result = await importer.importDocxToTiptap(new Uint8Array(await file.arrayBuffer())).catch(() => {
				throw store.error('validation', 'error.ws.contract_docx_invalid');
			});
			store.requireCaller(actor);
			requireEditor(store);
			return result;
		},
		seed: async (selection) => installTemplates(store, selection),
	};
}
