import type { VacationRequest } from '@clinks/domain/vacations';
import type { TargetTimeEntry, WorkAccount, WorkBlock, WorkDay, WorkWeek } from '@clinks/domain/work-time';
import type { CareMonth, CareOrder, VisitService } from '@clinks/domain/care-services';
import type { PhysioTariffSettings } from '@clinks/domain/physio-tariff';
import type { CareGoal, Medication, VitalLimits, VitalSign, Wound, WoundEntry } from '@clinks/domain/care-record';
import type { DocumentShareView } from '@clinks/contracts/documents';
import type { TenantId } from '@clinks/domain/ids';
import type {
	ClientFacet,
	EmployeeFacet,
	FinanceFacet,
	PatientFacet,
	ReferrerFacet,
} from '@clinks/domain/party-facets';
import type { PartyAddress } from '@clinks/domain/party-addresses';
import type { PartyContactPoint } from '@clinks/domain/party-contact-points';
import type { PartyEmployment } from '@clinks/domain/party-employments';
import type { PartyLink } from '@clinks/domain/party-links';
import type { PartyRoleEntry } from '@clinks/domain/party-roles';
import type { OrganizationProfile, Party, PersonProfile } from '@clinks/domain/party';
import type { AppNotification, AuditEntry } from '@clinks/domain/activity';
import type { Appointment } from '@clinks/domain/appointments';
import type { TimeEntry, VisitNeed, WeekRelease } from '@clinks/domain/care';
import type { ContactLabel, LabelGroup } from '@clinks/domain/contact-labels';
import type { Folder, StoredDocument } from '@clinks/domain/documents';
import type { Expense, Invoice } from '@clinks/domain/invoices';
import type { Campaign, MailMessage, MailTemplate } from '@clinks/domain/mail';
import type { ClinicalNote, Prescription } from '@clinks/domain/physio';
import type { Comment, Task } from '@clinks/domain/tasks';
import type { BrowserSession, Invitation, Membership, Role, Tenant, User } from '@clinks/domain/tenancy';
import type { StorageSettings } from '@clinks/domain/storage';
import type { MockMediaOffers, MockMediaEditorial, MockMediaSettings } from './snapshot/media.ts';
import type { MockInvoiceSend, MockBankImport, MockBankEntry } from './snapshot/finance.ts';
import type {
	MockMailDomain,
	MockMailSender,
	MockFilingAddress,
	MockNewsletterForm,
	MockNewsletterRequest,
	MockNewsletterConsent,
} from './snapshot/messaging.ts';
import type { MockWorkWindows, MockVisitReserves } from './snapshot/planning.ts';

export type { MockInvoiceSend, MockBankImport, MockBankEntry } from './snapshot/finance.ts';
export type {
	MockMailDomain,
	MockMailSender,
	MockFilingAddress,
	MockNewsletterForm,
	MockNewsletterRequest,
	MockNewsletterConsent,
} from './snapshot/messaging.ts';
export type { MockWorkWindows, MockVisitReserves } from './snapshot/planning.ts';

/** The demo's «Teilen-Link» (apps/api: document_shares; the server keeps only a hash of the token). */
export type MockDocumentShare = DocumentShareView & { tenantId: TenantId; documentId: string; token: string };

function rows<Row>(): Row[] {
	return [];
}

/** Row types, initial data and persistence keys are defined together. Every call owns its arrays. */
export function emptySnapshot() {
	return {
		tenants: rows<Tenant>(),
		users: rows<User>(),
		roles: rows<Role>(),
		memberships: rows<Membership>(),
		invitations: rows<Invitation>(),
		sessions: rows<BrowserSession>(),
		parties: rows<Party>(),
		partyPeople: rows<PersonProfile>(),
		partyOrganizations: rows<OrganizationProfile>(),
		partyEmployments: rows<PartyEmployment>(),
		partyContactPoints: rows<PartyContactPoint>(),
		partyAddresses: rows<PartyAddress>(),
		partyRoles: rows<PartyRoleEntry>(),
		clientFacets: rows<ClientFacet>(),
		patientFacets: rows<PatientFacet>(),
		employeeFacets: rows<EmployeeFacet>(),
		financeFacets: rows<FinanceFacet>(),
		referrerFacets: rows<ReferrerFacet>(),
		partyLinks: rows<PartyLink>(),
		labelGroups: rows<LabelGroup>(),
		labels: rows<ContactLabel>(),
		mediaOffers: rows<MockMediaOffers>(),
		appointments: rows<Appointment>(),
		workWindows: rows<MockWorkWindows>(),
		visitReserves: rows<MockVisitReserves>(),
		mediaSettings: rows<MockMediaSettings>(),
		mediaEditorial: rows<MockMediaEditorial>(),
		folders: rows<Folder>(),
		documents: rows<StoredDocument>(),
		invoices: rows<Invoice>(),
		expenses: rows<Expense>(),
		tasks: rows<Task>(),
		comments: rows<Comment>(),
		mails: rows<MailMessage>(),
		templates: rows<MailTemplate>(),
		campaigns: rows<Campaign>(),
		prescriptions: rows<Prescription>(),
		notes: rows<ClinicalNote>(),
		timeEntries: rows<TimeEntry>(),
		visitNeeds: rows<VisitNeed>(),
		weekReleases: rows<WeekRelease>(),
		workBlocks: rows<WorkBlock>(),
		workDays: rows<WorkDay>(),
		workWeeks: rows<WorkWeek>(),
		workAccounts: rows<WorkAccount>(),
		vacationRequests: rows<VacationRequest>(),
		targetTimes: rows<TargetTimeEntry>(),
		careOrders: rows<CareOrder>(),
		visitServices: rows<VisitService>(),
		careMonths: rows<CareMonth>(),
		physioTariffSettings: rows<PhysioTariffSettings>(),
		careGoals: rows<CareGoal>(),
		medications: rows<Medication>(),
		vitalLimits: rows<VitalLimits>(),
		vitalSigns: rows<VitalSign>(),
		wounds: rows<Wound>(),
		woundEntries: rows<WoundEntry>(),
		notifications: rows<AppNotification>(),
		audit: rows<AuditEntry & { mergedId?: string }>(),
		storageSettings: rows<StorageSettings>(),
		invoiceSends: rows<MockInvoiceSend>(),
		bankImports: rows<MockBankImport>(),
		bankEntries: rows<MockBankEntry>(),
		mailDomains: rows<MockMailDomain>(),
		mailSenders: rows<MockMailSender>(),
		mailFilingAddresses: rows<MockFilingAddress>(),
		newsletterForms: rows<MockNewsletterForm>(),
		newsletterRequests: rows<MockNewsletterRequest>(),
		newsletterConsents: rows<MockNewsletterConsent>(),
		documentShares: rows<MockDocumentShare>(),
	};
}

type Initial = ReturnType<typeof emptySnapshot>;
export type TableName = keyof Initial;
export type Tables = { [Name in TableName]: Initial[Name][number] };
export type Snapshot = { [Name in TableName]: Tables[Name][] };
export const tableNames: readonly TableName[] = Object.keys(emptySnapshot()) as TableName[];
