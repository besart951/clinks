import { type TenantId } from '@clinks/domain/ids';
import type { Party } from '@clinks/domain/party';
import type { User } from '@clinks/domain/tenancy';
import { type SeedContext, add, between } from './context.ts';

export function seedCampaigns(context: SeedContext, tenantId: TenantId, tenantName: string, me: User) {
	const campaigns: [string, 'draft' | 'review' | 'scheduled' | 'sent'][] = [
		['Winterprogramm', 'sent'],
		['Infoabend Januar', 'review'],
		['Neue Öffnungszeiten', 'scheduled'],
		['Rückenkurs Frühling', 'draft'],
	];
	for (const [name, status] of campaigns) {
		const recipients = status === 'sent' ? between(context, 180, 420) : 0;
		add(context, 'campaigns', {
			tenantId,
			name,
			subject: `${name} bei ${tenantName}`,
			previewText: 'Alles Wichtige auf einen Blick',
			body: `Guten Tag {vorname}\n\n${name}: Hier finden Sie alle Informationen.\n\nFreundliche Grüsse\n${tenantName}`,
			// The option «Newsletter» comes with the labels at the end (`seedLabels`).
			audienceLabels: [],
			status,
			scheduledAt: status === 'scheduled' ? new Date(context.now.getTime() + 3 * 86_400_000).toISOString() : null,
			sentAt: status === 'sent' ? new Date(context.now.getTime() - 12 * 86_400_000).toISOString() : null,
			approvedBy: status === 'scheduled' || status === 'sent' ? me.id : null,
			submittedBy: status === 'draft' ? null : me.id,
			stats: {
				recipients,
				sent: recipients,
				bounced: Math.round(recipients * 0.02),
				unsubscribes: Math.round(recipients * 0.01),
			},
		});
	}
}

export function seedConsents(context: SeedContext, physioId: TenantId, patients: Party[], besi: User) {
	for (const patient of patients.slice(0, 20)) context.extraLabels.set(patient.id, ['Newsletter']);
	for (const patient of patients.slice(0, 16)) {
		const point = context.snapshot.partyContactPoints.find(
			(row) => row.partyId === patient.id && row.channel === 'email',
		);
		if (!point) continue;
		const email = point.value.trim().toLowerCase();
		patient.newsletter = 'subscribed';
		patient.newsletterEmail = email;
		patient.newsletterConsentAt = patient.createdAt;
		context.snapshot.newsletterConsents.push({
			id: `${patient.id}-consent`,
			email,
			createdAt: patient.createdAt,
			tenantId: physioId,
			partyId: patient.id,
			campaignId: null,
			status: 'subscribed',
			source: 'import',
			consentText: '',
			note: 'Übernahme aus dem bisherigen Programm',
			actorName: `${besi.firstName} ${besi.lastName}`,
		});
	}
}
