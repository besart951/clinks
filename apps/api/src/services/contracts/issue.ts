import type { Tx } from '@clinks/db/scope';
import {
	completeContractTerms,
	requiredContractTerms,
	resolveContractPlaceholders,
	type ContractPlaceholderContext,
	type ContractScope,
} from '@clinks/domain/contracts';
import type { IssueContract } from '@clinks/contracts/contracts';
import { editorPdf, practiceLogo } from './render.ts';
import { bestPhone, toContactable } from '@clinks/domain/party-contactable';
import { loadPartyAggregate } from '../party-loader.ts';
import { requirePermission } from '../permissions.ts';
import { uuid } from '../../crypto.ts';
import { issueLink } from '../one-time.ts';
import type { Caller, Services } from '../context.ts';
import {
	requireWrite,
	missing,
	invalid,
	listSigners,
	handoffUrl,
	tokenFor,
	auditEvent,
	reserve,
	lockKey,
} from './common.ts';
import { bookingTemplateSigner, detachBookingTemplate } from '../booking/default-contract.ts';
import { audit } from '../audit.ts';
import { activateSigners, practiceSign } from './workflow.ts';

async function context(
	tx: Tx,
	tenantId: string,
	partyId: string,
	userId: string | null,
	scope: ContractScope,
	now: Date,
) {
	const tenant = await tx
		.selectFrom('tenants')
		.select(['name', 'address', 'vatNumber', 'locale', 'invoiceSettings', 'logoDataUrl'])
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	const aggregate = await loadPartyAggregate(tx, partyId);
	if (!aggregate || aggregate.party.archived) throw missing();
	const person = aggregate.identity.kind === 'person' ? aggregate.identity.person : null;
	const clinical = scope === 'physio' || scope === 'spitex';
	const contact = toContactable(aggregate, clinical ? 'care' : scope === 'finance' ? 'billing' : 'general');
	const health = scope === 'physio' ? aggregate.facets.patient : scope === 'spitex' ? aggregate.facets.client : null;
	const insurer = clinical
		? await tx
				.selectFrom('party_links as l')
				.innerJoin('parties as p', 'p.id', 'l.linkedPartyId')
				.select('p.displayName')
				.where('l.partyId', '=', partyId)
				.where('l.kind', '=', 'insurer')
				.where((eb) => eb.or([eb('l.role', 'is', null), eb('l.role', '=', scope === 'physio' ? 'patient' : 'client')]))
				.orderBy('l.role', 'asc')
				.orderBy('l.id')
				.executeTakeFirst()
		: null;
	const issuer = userId
		? await tx.selectFrom('users').select(['firstName', 'lastName']).where('id', '=', userId).executeTakeFirst()
		: null;
	const sender = await tx
		.selectFrom('mailSenders')
		.select('address')
		.where('kind', '=', 'business')
		.orderBy('isDefault', 'desc')
		.orderBy('id')
		.executeTakeFirst();
	const addressLine = (a: { street: string; houseNumber: string; zip: string; city: string }) =>
		[[a.street, a.houseNumber].filter(Boolean).join(' '), [a.zip, a.city].filter(Boolean).join(' ')]
			.filter(Boolean)
			.join(', ');
	const values: ContractPlaceholderContext = {
		'practice.name': tenant.name,
		'practice.address': addressLine(tenant.address),
		'practice.uid': tenant.vatNumber,
		'practice.email': sender?.address ?? tenant.invoiceSettings.replyTo ?? '',
		'party.firstName': person?.firstName ?? '',
		'party.lastName': person?.lastName ?? contact.displayName,
		'party.salutation': person?.salutation,
		'party.birthDate': person?.birthday ?? '',
		'party.email': contact.email ?? undefined,
		'party.phone': bestPhone(contact) ?? undefined,
		'party.address': contact.address ? addressLine(contact.address) : '',
		'party.ahv': health?.ahvNumber,
		'party.insurer': insurer?.displayName,
		'issuer.name': issuer ? [issuer.firstName, issuer.lastName].filter(Boolean).join(' ') : tenant.name,
		'issue.date': new Intl.DateTimeFormat(tenant.locale, { dateStyle: 'medium', timeZone: 'Europe/Zurich' }).format(
			now,
		),
	};
	return { values, patient: contact.displayName, practice: tenant.name, logo: tenant.logoDataUrl };
}
export async function links(tx: Tx, services: Services, id: string) {
	const signers = await listSigners(tx, id);
	return signers
		.filter((s) => s.kind === 'external' && s.status === 'pending' && s.delivery !== 'email')
		.map((s) => ({ roleKey: s.roleKey, url: handoffUrl(services, id, s.id) }));
}
export async function issueContractFromTemplate(
	tx: Tx,
	services: Services,
	scope: { tenantId: string; userId: string | null },
	input: IssueContract,
	caller: Caller,
	booking = false,
) {
	const template = await tx
		.selectFrom('contractTemplates')
		.selectAll()
		.where('id', '=', input.templateId)
		.forShare()
		.executeTakeFirst();
	if (!template || !template.currentVersionId || template.archived) throw missing();
	if (scope.userId) {
		await requireWrite(tx, { ...scope, userId: scope.userId }, template.scope);
	} else if (!booking || template.scope !== 'physio') throw invalid();
	if (
		(input.documentJsonOverride && template.kind !== 'editor') ||
		(input.linkDocument && ['physio', 'spitex'].includes(template.scope))
	)
		throw invalid();
	if (input.linkDocument && scope.userId) await requirePermission(tx, scope.tenantId, scope.userId, 'documents.write');
	const receipt = scope.userId
		? await reserve(tx, { ...scope, userId: scope.userId }, 'issue', input.requestId, input)
		: { id: uuid(), replay: false };
	if (receipt.replay) return { id: receipt.id, links: await links(tx, services, receipt.id) };
	const version = await tx
		.selectFrom('contractTemplateVersions')
		.selectAll()
		.where('id', '=', template.currentVersionId)
		.executeTakeFirstOrThrow();
	const roleKeys = new Set(input.signers.map((s) => s.roleKey));
	if (
		roleKeys.size !== input.signers.length ||
		version.signerRoles.some((r) => r.required && !roleKeys.has(r.key)) ||
		input.signers.some((s) => !version.signerRoles.some((r) => r.key === s.roleKey))
	)
		throw invalid();
	const now = services.now(),
		c = await context(tx, scope.tenantId, input.partyId, scope.userId, template.scope, now);
	const doc = input.documentJsonOverride ?? version.documentJson;
	const terms = { ...input.terms };
	if (booking && requiredContractTerms(doc).includes('booking.cancellationHours')) {
		const config = await tx
			.selectFrom('bookingSettings')
			.select('cancellationCutoffHours')
			.where('tenantId', '=', scope.tenantId)
			.executeTakeFirstOrThrow();
		terms['booking.cancellationHours'] = String(config.cancellationCutoffHours);
	}
	if (!completeContractTerms(doc, terms)) throw invalid();
	const resolved = doc ? resolveContractPlaceholders(doc, { ...c.values, ...terms }) : null;
	const snapshotJson = resolved
		? { ...resolved, attrs: { ...resolved.attrs, practiceName: c.practice, patientName: c.patient } }
		: null;
	const practiceLogoDataUrl = resolved?.attrs?.showLogo && practiceLogo(c.logo) ? c.logo : null;
	if (snapshotJson)
		await editorPdf(
			{ title: template.title, locale: template.locale, fields: version.fields, documentJson: snapshotJson },
			practiceLogoDataUrl,
		);
	const row = await tx
		.insertInto('contracts')
		.values({
			id: receipt.id,
			tenantId: scope.tenantId,
			scope: template.scope,
			kind: template.kind,
			templateId: template.id,
			templateVersionId: version.id,
			partyId: input.partyId,
			title: template.title,
			locale: template.locale,
			signingOrder: template.signingOrder,
			requireOtp: template.requireOtp,
			allowRecipientDecline: template.allowRecipientDecline,
			snapshotJson,
			basePdfObjectKey: version.basePdfObjectKey,
			basePdfObjectVersion: version.basePdfObjectVersion,
			basePdfStorageId: version.basePdfStorageId,
			basePdfSha256: version.basePdfSha256,
			fieldsSnapshot: JSON.stringify(version.fields),
			expiresAt: new Date(now.getTime() + template.defaultExpiryHours * 3600000),
			createdBy: scope.userId,
			createdAt: now,
			linkDocumentRequested: input.linkDocument,
			practiceLogoDataUrl,
		})
		.returningAll()
		.executeTakeFirstOrThrow();
	for (const role of version.signerRoles) {
		const who = input.signers.find((s) => s.roleKey === role.key);
		if (!who) continue;
		if (
			(role.kind === 'practice' && !who.userId) ||
			(role.kind === 'external' &&
				(who.userId || ((template.requireOtp || input.delivery === 'email') && !who.signerEmail)))
		)
			throw invalid();
		let email = who.signerEmail ?? null;
		if (who.userId) {
			const member = await tx
				.selectFrom('memberships as m')
				.innerJoin('users as u', 'm.userId', 'u.id')
				.select('u.email')
				.where('m.userId', '=', who.userId)
				.where('m.tenantId', '=', scope.tenantId)
				.where('m.status', '=', 'active')
				.executeTakeFirst();
			if (!member) throw invalid();
			email = member.email;
		}
		if (who.partyId && !(await tx.selectFrom('parties').select('id').where('id', '=', who.partyId).executeTakeFirst()))
			throw invalid();
		const id = uuid();
		await tx
			.insertInto('contractSigners')
			.values({
				id,
				tenantId: scope.tenantId,
				contractId: row.id,
				roleKey: role.key,
				roleLabel: role.label,
				kind: role.kind,
				signingOrder: role.order,
				required: role.required,
				partyId: who.partyId ?? null,
				userId: who.userId ?? null,
				signerName: who.signerName,
				signerEmail: email,
				status: 'waiting',
				delivery: input.delivery,
			})
			.execute();
		if (role.kind === 'external')
			await issueLink(
				tx,
				{ purpose: 'contract_sign', tenantId: scope.tenantId, contractSignerId: id, now, expiresAt: row.expiresAt },
				tokenFor(services, id),
			);
	}
	await auditEvent(tx, row, 'issued', { actorUserId: scope.userId ?? undefined, at: now });
	await activateSigners(tx, services, row);
	if (input.practiceSignature) {
		if (!scope.userId) throw invalid();
		await practiceSign(
			tx,
			services,
			row,
			{ tenantId: scope.tenantId, userId: scope.userId },
			input.practiceSignature,
			caller,
		);
	}
	return { id: row.id, links: await links(tx, services, row.id) };
}
export async function issueBookingContract(
	tx: Tx,
	services: Services,
	input: { tenantId: string; partyId: string; templateId: string; requestId: string; verifiedEmail: string },
	caller: Caller,
) {
	await lockKey(tx, ['booking-contract', input.tenantId, input.partyId, input.templateId].join(':'));
	const existing = await tx
		.selectFrom('contracts')
		.select('id')
		.where('partyId', '=', input.partyId)
		.where('templateId', '=', input.templateId)
		.where((eb) =>
			eb.or([
				eb('status', '=', 'signed'),
				eb.and([eb('status', 'in', ['pending', 'partially_signed']), eb('expiresAt', '>', services.now())]),
			]),
		)
		.executeTakeFirst();
	if (existing) return null;
	const signer = await bookingTemplateSigner(tx, input.templateId);
	if (!signer) {
		await detachBookingTemplate(tx, input.tenantId, input.templateId, 'skipped');
		await audit(
			tx,
			{
				tenantId: input.tenantId,
				actorId: null,
				action: 'booking.contract_skipped',
				target: input.requestId,
				meta: { templateId: input.templateId },
			},
			caller,
		);
		return null;
	}
	const person = await tx
		.selectFrom('parties')
		.select('displayName')
		.where('id', '=', input.partyId)
		.where('archived', '=', false)
		.executeTakeFirst();
	if (!person) throw missing();
	const created = await issueContractFromTemplate(
		tx,
		services,
		{ tenantId: input.tenantId, userId: null },
		{
			requestId: input.requestId,
			templateId: input.templateId,
			partyId: input.partyId,
			delivery: 'link',
			signers: [
				{
					roleKey: signer.key,
					signerName: person.displayName,
					signerEmail: input.verifiedEmail,
					partyId: input.partyId,
				},
			],
			linkDocument: false,
		},
		caller,
		true,
	);
	return created.links[0]?.url ?? null;
}
