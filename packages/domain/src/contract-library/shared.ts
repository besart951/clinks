import { channels, contact, duration, voluntary, type Draft } from './clauses.ts';

// Clinical documents stay in each clinical scope, including documents used by both professions.
export function shared(scope: 'physio' | 'spitex'): Draft[] {
	return [
		{
			key: scope + '-notice',
			scope,
			title: ['Datenschutzinformation', 'Privacy notice'],
			recommended: true,
			sections: [
				[
					'Verantwortung und Zweck\n{{practice.name}} ist für die Bearbeitung verantwortlich. Kontakt für Datenschutzfragen: {{terms.contact}}. Wir verwenden Ihre Stamm-, Gesundheits-, Termin- und Abrechnungsdaten zur Organisation, Versorgung, Dokumentation und Abrechnung. Wir erhalten diese Angaben von Ihnen sowie im zulässigen Umfang von beteiligten Stellen.',
					'Controller and purpose\n{{practice.name}} is responsible for processing. Privacy contact: {{terms.contact}}. We use identity, health, appointment and billing information to organize, provide, document and bill for care. We obtain information from you and, where permitted, from parties involved.',
				],
				[
					'Weitergabe\nEmpfänger, eingesetzte Dienstleister und jeweiliger Zweck: {{terms.recipients}}. Bearbeitung im Ausland, betroffene Länder und Garantien oder Ausnahmen: {{terms.transfer}}. Wir beschränken die Weitergabe auf das Erforderliche und holen nötige Einwilligungen separat ein.',
					'Disclosures\nRecipients, processors and respective purposes: {{terms.recipients}}. Processing abroad, countries and safeguards or exceptions: {{terms.transfer}}. We limit disclosures to what is necessary and obtain required consents separately.',
				],
				[
					'Aufbewahrung und Rechte\nWir schützen die Akte mit beschränktem Zugang. Aufbewahrung und Löschung: {{terms.retention}}. Sie können Auskunft und Berichtigung verlangen und im gesetzlichen Rahmen die Löschung oder Einschränkung beantragen. Bei Fragen wenden Sie sich an die oben genannte Stelle oder die zuständige Datenschutzaufsicht.',
					'Retention and rights\nWe restrict access to protect your records. Retention and deletion: {{terms.retention}}. You can request access, correction and, where applicable, erasure or restriction. Please contact the office above or the competent data protection authority with concerns.',
				],
				[
					'Empfang\nEine Unterschrift bestätigt ausschliesslich den Erhalt dieser Information. Sie ist freiwillig und erlaubt keine zusätzlichen Bearbeitungen.',
					'Receipt\nSigning only acknowledges receipt of this notice. It is optional and does not authorize additional processing.',
				],
			],
		},
		{
			key: scope + '-family',
			scope,
			title: ['Auskunftsermächtigung für Angehörige', 'Permission to inform relatives'],
			sections: [
				[
					'Auskunft\nIch erlaube {{practice.name}}, folgenden Bezugspersonen Auskunft zu geben: {{terms.recipients}}. Zulässige Themen und ausdrücklich ausgenommene Angaben: {{terms.data}}. Die Auskunft dient folgendem Zweck: {{terms.purpose}}.',
					'Disclosure\nI authorize {{practice.name}} to inform the following people: {{terms.recipients}}. Permitted topics and explicit exclusions: {{terms.data}}. Purpose: {{terms.purpose}}.',
				],
				channels,
				duration,
				voluntary,
			],
		},
		{
			key: scope + '-digital',
			scope,
			title: ['Einwilligung zur elektronischen Kommunikation', 'Consent to electronic communication'],
			sections: [
				[
					'Kontaktweg\nIch wähle für {{terms.purpose}} den folgenden Kanal und die geprüfte Zieladresse: {{terms.channel}}. Übermittelt werden dürfen nur: {{terms.data}}. Änderungen der Adresse oder einen fremden Zugriff melde ich sofort.',
					'Contact channel\nFor {{terms.purpose}} I choose this channel and verified destination: {{terms.channel}}. Only this information may be sent: {{terms.data}}. I will promptly report changes of address or unauthorized access.',
				],
				[
					'Risiken und Alternativen\nNachrichten können fehlgeleitet, verspätet oder von Dritten mitgelesen werden. Für sensible Inhalte vereinbaren wir einen geschützten Weg. Ich kann stattdessen persönlichen oder postalischen Kontakt wählen. Für Notfälle nutze ich diesen Kanal nicht.',
					'Risks and alternatives\nMessages may be misdirected, delayed or read by others. We agree on a secure channel for sensitive content. I may choose in-person or postal contact instead. I will not use this channel for emergencies.',
				],
				duration,
				voluntary,
			],
		},
		{
			key: scope + '-minor',
			scope,
			title: ['Vertretung bei Minderjährigen', 'Representation of minors'],
			sections: [
				[
					'Beteiligte\nDas Dokument betrifft die oben genannte minderjährige Person. Vertretung, Beziehung und Kontakt: {{terms.representative}}. Geprüfter Nachweis, Umfang und Grenzen der Vertretungsbefugnis: {{terms.purpose}}. Veränderungen melden wir einander umgehend.',
					'Participants\nThis concerns the minor named above. Representative, relationship and contact: {{terms.representative}}. Verified evidence, scope and limits of authority: {{terms.purpose}}. We promptly notify one another of changes.',
				],
				[
					'Entscheidungen und Vertraulichkeit\nWir beziehen das Kind altersgerecht ein und prüfen die Urteilsfähigkeit für die jeweilige Entscheidung. Wir respektieren die eigenen Rechte und die Vertraulichkeit der urteilsfähigen minderjährigen Person. Bei unklarer Zuständigkeit klären wir die Berechtigung vor der Auskunft oder Entscheidung.',
					'Decisions and confidentiality\nWe involve the child appropriately for their age and assess capacity for each decision. We respect the rights and privacy of minors capable of making the decision. If authority is unclear we clarify it before disclosure or decision.',
				],
				[
					'Organisation\nTerminabsprachen und Rechnungskontakt: {{terms.contact}}. Diese Erklärung dokumentiert die geprüfte Vertretung. Sie begründet keine pauschale Behandlungszustimmung. Die vertretende Person unterzeichnet in ihrer angegebenen Funktion.',
					'Arrangements\nScheduling and billing contact: {{terms.contact}}. This statement records verified authority. It does not grant blanket consent to treatment. The representative signs in the stated capacity.',
				],
				duration,
			],
		},
		{
			key: scope + '-instalments',
			scope,
			title: ['Ratenzahlungsvereinbarung', 'Installment agreement'],
			bilateral: true,
			sections: [
				[
					'Rechnungen\nBetroffene Rechnungsnummern, bisherige Zahlungen und offener Gesamtbetrag in CHF: {{terms.price}}. Wir vereinbaren folgende Beträge, Fälligkeiten, Zahlungsreferenz und Schlussrate: {{terms.payment}}.',
					'Invoices\nInvoice references, prior payments and total outstanding in CHF: {{terms.price}}. Agreed amounts, due dates, payment reference and final installment: {{terms.payment}}.',
				],
				[
					'Verlauf\nWir rechnen alle Eingänge an und bestätigen den Restbetrag auf Anfrage. Vorzeitige Zahlung ist ohne Mehrkosten möglich. Für den eingehaltenen Plan erheben wir keine zusätzlichen Gebühren. Neue Rechnungen bleiben separat fällig.',
					'Progress\nWe credit each payment and confirm the balance on request. Early payment is free. No additional fees apply if the plan is followed. New bills remain separately due.',
				],
				[
					'Schwierigkeiten\nBei Zahlungsschwierigkeiten nehmen Sie frühzeitig Kontakt auf. Fehlt eine Rate, melden wir den Rückstand und vereinbaren das weitere Vorgehen. Änderungen halten wir fest. Mit vollständigem Eingang bestätigen wir den Ausgleich.',
					'Difficulties\nContact us early if payment becomes difficult. If an installment is missed we notify you and discuss next steps. We record changes and confirm settlement when payment is complete.',
				],
				contact,
			],
		},
		{
			key: scope + '-publicity',
			scope,
			title: ['Einwilligung zur Veröffentlichung von Bildern', 'Consent to publish images'],
			sections: [
				[
					'Freigabe\nIch erlaube {{practice.name}}, nur folgende von mir geprüfte Aufnahmen und Begleittexte zu verwenden: {{terms.data}}. Zweck, Medien, Zielgruppe und Namensnennung: {{terms.purpose}}. Jede weitere Nutzung braucht eine eigene Freigabe. Eine therapeutische Aufnahme allein gibt kein Recht zur Veröffentlichung.',
					'Release\nI allow {{practice.name}} to use only these images and captions I have reviewed: {{terms.data}}. Purpose, media, audience and use of my name: {{terms.purpose}}. Further use requires separate permission. Clinical recording alone gives no publication rights.',
				],
				[
					'Reichweite\nEine Veröffentlichung kann einen Bezug zur Behandlung erkennen lassen. Online-Inhalte können weltweit kopiert und weitergegeben werden. Bei Widerruf stoppen wir künftige Veröffentlichungen und entfernen kontrollierbare Inhalte. Bereits verteilte Drucksachen oder Kopien Dritter lassen sich unter Umständen nicht zurückholen.',
					'Reach\nPublication may reveal a connection with treatment. Online content may be copied and shared globally. On withdrawal we stop future publication and remove content we control. Distributed print materials or third-party copies may be impossible to retrieve.',
				],
				duration,
				voluntary,
			],
		},
		{
			key: scope + '-exercises',
			scope,
			title: ['Videothek und Heimübungen', 'Video library and home exercises'],
			sections: [
				[
					'Persönlicher Zugang\nSie erhalten persönlichen Zugriff auf {{terms.services}}. Zugangsdaten und Videos dürfen weder weitergegeben noch veröffentlicht werden. Bitte melden Sie verlorene Zugänge umgehend zur Sperrung. Kosten oder unentgeltliche Nutzung: {{terms.price}}.',
					'Personal access\nYou receive individual access to {{terms.services}}. Do not share credentials or distribute videos. Promptly report lost access so we can block it. Price or free access: {{terms.price}}.',
				],
				[
					'Begleitung\nWir erklären die Übungen individuell und überprüfen sie beim vereinbarten Folgetermin. Orientieren Sie sich am abgestimmten Plan. Bei Unsicherheit oder Beschwerden unterbrechen Sie die Übung und nehmen Kontakt auf. Der Zugang bietet keine laufende Überwachung.',
					'Support\nWe explain exercises individually and review them at the agreed follow-up. Follow the agreed plan. If unsure or uncomfortable, pause and contact us. Access does not provide continuous monitoring.',
				],
				[
					'Nutzungsdaten\nGespeicherte Fortschrittsdaten, Zugriff und Löschung: {{terms.retention}}. Bei Ende der Freigabe sperren wir den Zugang. Bei technischen Problemen besprechen wir einen anderen Weg für die Anleitung.',
					'Usage information\nProgress data stored, access and deletion: {{terms.retention}}. Access is blocked when authorization ends. If technology fails we discuss other ways to provide instructions.',
				],
				duration,
				contact,
			],
		},
	];
}
