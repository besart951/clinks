import { campaignRules } from './newsletter/targeting.ts';
import { type WorkspaceCache } from '../data/database.ts';
import { type RequestContext } from '../data/repository.ts';
import { documentRules } from './documents/rules.ts';
import { demoSharedFiles } from './documents/shared-files.ts';
import { demoDocumentSharing } from './documents/shares.ts';
import { MockBankImports } from './finance/bank-imports.ts';
import { MockInvoiceArchive } from './finance/invoice-archive.ts';
import { demoInvoiceLinks } from './finance/invoice-links.ts';
import { demoInvoiceSends } from './finance/invoice-sends.ts';
import { financeRules } from './finance/rules.ts';
import { demoPublicKey } from './mail/keys.ts';
import { MockMailOutgoing } from './mail/outgoing.ts';
import { demoMailSettings } from './mail/settings.ts';
import { MockCampaignWorkflow } from './newsletter/campaigns.ts';
import { demoNewsletterConsents } from './newsletter/consents.ts';
import { demoNewsletterForms } from './newsletter/forms.ts';
import { demoNewsletterSignup } from './newsletter/signup.ts';
import { demoNewsletterUnsubscribe } from './newsletter/unsubscribe.ts';
import { careRecordRules } from './spitex/care-record.ts';
import { careRules } from './spitex/care-services.ts';
import { planningRules } from './calendar/rules.ts';
import type { DemoContractArchive } from './parties/archive.ts';
import { mergeDemoParties } from './parties/merge.ts';
import { partyRules } from './parties/rules.ts';
import type { DemoRuleMap } from './rules.ts';
import { taskRules } from './tasks/rules.ts';
import { workRules } from './time/rules.ts';
import type { Backend } from '../backend/types.ts';
import { createWorkspaceApi } from '../data/workspace-api.ts';
import type { DemoBookingStore } from './booking/state.ts';
import { DemoWorkspaceTables } from './workspace-tables.ts';

/** One rule set for the local tables. Mail, delivery and sharing use their own ports. */
export function demoRepositories(
	db: Pick<WorkspaceCache, 'table' | 'request' | 'replace' | 'merge' | 'recipient'>,
	context: RequestContext,
	contractArchive: DemoContractArchive | null = null,
	bookings?: DemoBookingStore,
) {
	const archive = new MockInvoiceArchive(db, context);
	const rules: DemoRuleMap = {
		...partyRules(db, context, contractArchive),
		...planningRules(db, context, bookings),
		...workRules(db, context),
		...taskRules(db, context),
		...documentRules(db, context),
		...financeRules(db, context, archive),
		mails: { label: (row) => row.subject },
		campaigns: campaignRules(db, context),
		prescriptions: { label: (row) => row.diagnosis },
		physio_notes: {
			label: (row) => row.date,
		},
		...careRules(db, context),
		...careRecordRules(db, context),
	};

	const api = createWorkspaceApi(new DemoWorkspaceTables(db, context, rules), context);
	return {
		api,
		invoiceSends: { ...demoInvoiceSends(db, context, archive), ...demoInvoiceLinks(db.recipient, context) },
		bankImports: new MockBankImports(db, context),
		mailSettings: demoMailSettings(db, context, demoPublicKey),
		mailOutgoing: new MockMailOutgoing(db, context),
		documentShares: { ...demoDocumentSharing(db, context), ...demoSharedFiles(db.recipient, context) },
		newsletterForms: { ...demoNewsletterForms(db, context), ...demoNewsletterSignup(db.recipient, context) },
		newsletterConsents: { ...demoNewsletterConsents(db, context), ...demoNewsletterUnsubscribe(db.recipient, context) },
		campaignWorkflow: new MockCampaignWorkflow(db, context),

		invoicePdfUrl: async (invoice) => (await api.documents.get(invoice.documentId)).dataUrl,
		partyMerge: (keepId, mergeId) => mergeDemoParties({ db, context, archive: contractArchive }, keepId, mergeId),
	} satisfies Pick<
		Backend,
		| 'api'
		| 'invoiceSends'
		| 'bankImports'
		| 'mailSettings'
		| 'mailOutgoing'
		| 'documentShares'
		| 'newsletterForms'
		| 'newsletterConsents'
		| 'campaignWorkflow'
		| 'invoicePdfUrl'
		| 'partyMerge'
	>;
}
