import { type TenantId } from '@clinks/domain/ids';
import type { Party } from '@clinks/domain/party';
import type { User } from '@clinks/domain/tenancy';
import { type SeedContext, add, between } from './context.ts';

// Each topic as a patient writes it and as the practice answers it.
const topics = [
	{
		subject: 'Terminanfrage',
		asks: 'Haben Sie nächste Woche am Nachmittag noch einen Termin frei?',
		answers: 'Am Dienstag um 14:00 Uhr ist noch ein Termin frei. Passt Ihnen das?',
	},
	{
		subject: 'Frage zur Rechnung',
		asks: 'Auf der letzten Rechnung verstehe ich eine Position nicht. Können Sie mir kurz erklären, wofür sie steht?',
		answers: 'Die Position betrifft die zweite Sitzung im Oktober. Bei weiteren Fragen melden Sie sich gern.',
	},
	{
		subject: 'Verschiebung nächste Woche',
		asks: 'Ich schaffe es nächste Woche leider nicht zum vereinbarten Termin. Lässt er sich verschieben?',
		answers: 'Wir haben Ihren Termin auf die Woche darauf verschoben.',
	},
	{
		subject: 'Kostengutsprache',
		asks: 'Meine Krankenkasse verlangt eine Kostengutsprache. Können Sie mir sagen, wie ich dazu komme?',
		answers: 'Die Kostengutsprache haben wir Ihrer Krankenkasse zugestellt.',
	},
	{
		subject: 'Danke für die Behandlung',
		asks: 'Vielen Dank für die Behandlung. Es geht mir schon deutlich besser.',
		answers: 'Vielen Dank für Ihre Rückmeldung. Wir freuen uns, dass es Ihnen besser geht.',
	},
	{
		subject: 'Neue Adresse',
		asks: 'Ich bin umgezogen. Bitte senden Sie Rechnungen künftig an meine neue Adresse.',
		answers: 'Wir haben Ihre neue Adresse erfasst.',
	},
	{
		subject: 'Rückruf erbeten',
		asks: 'Können Sie mich bitte heute oder morgen zurückrufen?',
		answers: 'Wir haben Sie leider nicht erreicht. Wann passt es Ihnen am besten?',
	},
	{
		subject: 'Unterlagen Versicherung',
		asks: 'Die Versicherung braucht noch einen Bericht von Ihnen. Können Sie ihn dorthin senden?',
		answers: 'Den Bericht haben wir direkt an Ihre Versicherung gesendet.',
	},
];
function seedMessages(context: SeedContext, tenantId: TenantId, me: User, parties: Party[]) {
	const sender = `${me.firstName} ${me.lastName}`;
	for (let index = 0; index < 16; index++) {
		const party = parties[index % parties.length];
		const partyEmail = context.emails.get(party.id) ?? '';
		const topic = topics[index % topics.length];
		const incoming = index < 12;
		const fromName = incoming ? party.displayName : sender;
		const sentAt = new Date(
			context.now.getTime() - index * 5 * 3_600_000 - between(context, 0, 120) * 60_000,
		).toISOString();
		add(context, 'mails', {
			tenantId,
			folder: incoming ? 'inbox' : index < 14 ? 'sent' : 'archive',
			from: incoming ? partyEmail : me.email,
			fromName,
			to: incoming ? [me.email] : [partyEmail],
			subject: topic.subject,
			body: `Guten Tag\n\n${incoming ? topic.asks : topic.answers}\n\nFreundliche Grüsse\n${fromName}`,
			sentAt,
			read: index > 3,
			starred: index === 2,
			partyId: party.id,
			messageId: null,
			delivery: null,
		});
	}
	add(context, 'mails', {
		tenantId,
		folder: 'drafts',
		from: me.email,
		fromName: sender,
		to: [],
		subject: 'Infoabend Januar',
		body: 'Liebe Kundinnen und Kunden\n\n',
		sentAt: context.now.toISOString(),
		read: true,
		starred: false,
		partyId: null,
		messageId: null,
		delivery: null,
	});
}

function seedTemplates(context: SeedContext, tenantId: TenantId) {
	add(context, 'templates', {
		tenantId,
		name: 'Terminbestätigung',
		subject: 'Ihr Termin bei {firma}',
		body: 'Guten Tag {vorname} {nachname}\n\nWir bestätigen Ihren Termin. Bitte melden Sie sich bei Verhinderung 24 Stunden vorher.\n\nFreundliche Grüsse\n{firma}',
	});
	add(context, 'templates', {
		tenantId,
		name: 'Zahlungserinnerung',
		subject: 'Erinnerung: offene Rechnung',
		body: 'Guten Tag {vorname} {nachname}\n\nIn unserer Buchhaltung ist eine Rechnung noch offen. Falls Sie bereits bezahlt haben, betrachten Sie diese Nachricht als gegenstandslos.\n\nFreundliche Grüsse\n{firma}',
	});
}

export function seedMail(context: SeedContext, tenantId: TenantId, me: User, parties: Party[]) {
	seedMessages(context, tenantId, me, parties);
	seedTemplates(context, tenantId);
}
