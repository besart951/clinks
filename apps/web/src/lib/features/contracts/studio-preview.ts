import type { Workspace } from '#lib/workspace-context.ts';
import type { TemplateInput, VersionInput } from '@clinks/contracts/contracts';
import {
	contractTextDocument,
	requiredContractTerms,
	resolveContractPlaceholders,
	type ContractPlaceholderContext,
} from '@clinks/domain/contracts';
import { contractLogo } from '#lib/data/contracts/logo';
import { placeholderLabel } from './placeholders';

export type StudioDisplay = Pick<Workspace, 't'> & {
	readonly i18n: Pick<Workspace['i18n'], 'date'>;
	readonly session: Pick<Workspace['session'], 'displayName' | 'tenant'>;
};

export function sampleDocument(workspace: StudioDisplay, version: VersionInput) {
	const context: ContractPlaceholderContext = {
		'practice.name': workspace.session.tenant?.name ?? '',
		'party.firstName': 'Léa',
		'party.lastName': 'Muster',
		'party.email': 'lea@example.invalid',
		'party.address': 'Musterstrasse 1, 8000 Zürich',
		'issuer.name': workspace.session.displayName,
		'issue.date': workspace.i18n.date(new Date().toISOString()),
	};
	for (const key of requiredContractTerms(version.documentJson))
		context[key] = '[' + placeholderLabel(workspace.t.bind(workspace), key) + ']';
	return resolveContractPlaceholders(version.documentJson ?? contractTextDocument(''), context);
}

export async function previewPdf(
	workspace: StudioDisplay,
	meta: TemplateInput,
	version: VersionInput,
	file: Blob | null,
) {
	if (meta.kind === 'pdf_overlay' && !file) throw Error(workspace.t('ui.ws.contract.no_base'));
	const doc = sampleDocument(workspace, version);
	const a = doc.attrs ?? {};
	const input = {
		documentJson: doc,
		title: meta.title,
		locale: meta.locale,
		fields: version.fields,
		roleLabels: Object.fromEntries(version.signerRoles.map((r) => [r.key, r.label])),
		draft: true,
		layout: {
			logo: a.showLogo ? contractLogo(workspace.session.tenant?.logoDataUrl) : undefined,
			margin: Number(a.margin ?? 48),
			header: String(a.header ?? ''),
			footer: a.footer !== false,
		},
	};

	const { contractPdf } = await import('../../data/contracts/render-pdf.ts');
	return contractPdf(input, meta.kind === 'pdf_overlay' ? (file ?? undefined) : undefined);
}
