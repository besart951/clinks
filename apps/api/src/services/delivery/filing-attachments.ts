import type { Tx } from '@clinks/db/scope';
import { maxDocumentBytes } from '@clinks/contracts/documents';
import { pickLocale, translate } from '../../i18n.ts';
import type { Services } from '../context.ts';
import { storeFile } from '../documents/archive.ts';
import type { MemberScope } from '../permissions.ts';
import type { InboundLetter } from '../ports/inbound.ts';

const validMime = /^[\w.+-]+\/[\w.+-]+$/u;
export async function fileAttachments(
	tx: Tx,
	services: Pick<Services, 'stores'>,
	scope: MemberScope,
	partyId: string | null,
	attachments: InboundLetter['attachments'],
) {
	if (!attachments.length) return;
	const { tenantId } = scope;
	const tenant = await tx.selectFrom('tenants').select('locale').where('id', '=', tenantId).executeTakeFirstOrThrow();
	const locale = pickLocale(tenant.locale);
	const folder = translate(locale, 'ui.ws.mail.filing_folder');
	const defaultFilename = translate(locale, 'ui.ws.mail.attachment_name');
	for (const file of attachments) {
		if (file.bytes.length > maxDocumentBytes) {
			console.warn(JSON.stringify({ event: 'mail.inbound_attachment_too_large', size: file.bytes.length }));
			continue;
		}
		const type = validMime.test(file.type) && file.type.length <= 128 ? file.type : 'application/octet-stream';
		await storeFile(tx, services, scope, {
			name: (file.name || defaultFilename).slice(0, 255),
			folder,
			bytes: new Uint8Array(file.bytes),
			type,
			targets: partyId ? [{ kind: 'party', id: partyId }] : [],
			locked: false,
		});
	}
}
