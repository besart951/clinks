import { offerWrite, type OfferView, type OfferManagement } from '@clinks/contracts/media-offers';
import { newId } from '@clinks/domain/ids';
export type OfferOptions = Pick<OfferManagement, 'merchants' | 'choices'> & { version?: string };
function local(value?: string | null) {
	if (!value) return '';
	const d = new Date(value);
	if (!Number.isFinite(d.getTime())) return '';
	return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export function offerDraft(data: OfferOptions, row: OfferView | null) {
	return {
		id: row?.id ?? newId<string>(),
		versionId: newId<string>(),
		revision: row?.revision ?? 0,
		title: row?.title ?? data.choices.find((c) => c.id === data.version)?.title ?? '',
		terms: row?.terms ?? '',
		merchantId: row?.merchantId ?? data.merchants[0]?.id ?? '',
		price: row ? row.amountRappen / 100 : undefined,
		unit: row?.unit ?? 'day',
		units: row?.units ?? 1,
		from: local(row?.startsAt),
		until: local(row?.endsAt),
		selected: row?.items.map((i) => i.id) ?? data.choices.filter((c) => c.id === data.version).map((c) => c.id),
	};
}

export function parseOffer(form: ReturnType<typeof offerDraft>, choices: OfferManagement['choices']) {
	return offerWrite.safeParse({
		id: form.id,
		versionId: form.versionId,
		revision: form.revision,
		title: form.title,
		terms: form.terms,
		merchantId: form.merchantId,
		amountRappen: Math.round((form.price ?? 0) * 100),
		unit: form.unit,
		units: form.units,
		startsAt: form.from ? (new Date(form.from).toJSON() ?? '') : null,
		endsAt: form.until ? (new Date(form.until).toJSON() ?? '') : null,
		items: choices.filter((i) => form.selected.includes(i.id)).map(({ id, kind }) => ({ id, kind })),
	});
}
