import type { Tx } from '@clinks/db/scope';
import type { ContractSignerRole } from '@clinks/domain/contracts';
import { bookingStaff, notifyBookingStaff } from './notifications.ts';

export function bookingSigner(roles: ContractSignerRole[]) {
	const required = roles.filter((role) => role.required);
	return required.length === 1 && required[0].kind === 'external' ? required[0] : null;
}

export async function bookingTemplateOptions(tx: Tx) {
	const templates = await tx
		.selectFrom('contractTemplates as t')
		.innerJoin('contractTemplateVersions as v', 'v.id', 't.currentVersionId')
		.select(['t.id', 't.title', 'v.signerRoles'])
		.where('t.scope', '=', 'physio')
		.where('t.archived', '=', false)
		.orderBy('t.title')
		.orderBy('t.id')
		.execute();
	return templates.filter((t) => bookingSigner(t.signerRoles)).map(({ id, title }) => ({ id, title }));
}

export async function bookingTemplateSigner(tx: Tx, id: string) {
	// Serialize with publishing/archiving before reading the immutable version or saving the setting.
	const template = await tx
		.selectFrom('contractTemplates')
		.select('currentVersionId')
		.where('id', '=', id)
		.where('scope', '=', 'physio')
		.where('archived', '=', false)
		.forShare()
		.executeTakeFirst();
	if (!template?.currentVersionId) return null;
	const version = await tx
		.selectFrom('contractTemplateVersions')
		.select('signerRoles')
		.where('id', '=', template.currentVersionId)
		.where('templateId', '=', id)
		.executeTakeFirst();
	return version ? bookingSigner(version.signerRoles) : null;
}

export async function detachBookingTemplate(
	tx: Tx,
	tenantId: string,
	templateId: string,
	reason: 'changed' | 'skipped' = 'changed',
) {
	const update = await tx
		.updateTable('bookingSettings')
		.set({ defaultContractTemplateId: null })
		.where('tenantId', '=', tenantId)
		.where('defaultContractTemplateId', '=', templateId)
		.executeTakeFirst();
	if (update.numUpdatedRows || reason === 'skipped') {
		const managers = await bookingStaff(tx, tenantId);
		await notifyBookingStaff(
			tx,
			tenantId,
			reason === 'skipped'
				? 'ui.ws.notification.booking_contract_skipped'
				: 'ui.ws.notification.booking_contract_unavailable',
			managers.map(({ userId }) => ({ userId, href: '/settings/booking' })),
		);
	}
}
