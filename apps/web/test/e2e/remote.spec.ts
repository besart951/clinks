import { api, apiUrl, codeFor, mailFor, mailpit } from './remote-http.ts';
import { submitLogin, signInOnDevice, password } from './remote-access.ts';
import { remoteSyncTests } from './remote-sync.ts';
import { remoteContractTests } from './remote-contracts.ts';
import { remoteBookingTests } from './remote-booking.ts';
import { clearRateLimits } from '@clinks/db/testing';
import { failOnCspViolations } from './csp-guard.ts';
import { owner, physiotherapyTenant } from './remote/practice.ts';
import { test } from './remote/devices.ts';
import { partyOps } from './remote/contact-rows.ts';
import { vacationTests } from './remote/vacation.ts';
import { onboardingTests } from './remote/onboarding.ts';
import { offlineTests } from './remote/offline.ts';
import { collaborationTests } from './remote/collaboration.ts';
import { spitexPlanTests } from './remote/spitex-plan.ts';
import { documentLinkTests } from './remote/document-link.ts';
import { invoicesTests } from './remote/invoices.ts';
import { newsletterTests } from './remote/newsletter.ts';
import { patientContractsTests } from './remote/patient-contracts.ts';
import { mediaTests } from './remote/media.ts';
import { filesTests } from './remote/files.ts';
import { twoFactorTests } from './remote/two-factor.ts';
import { phonesTests } from './remote/phones.ts';
import { chatTests } from './remote/chat.ts';

failOnCspViolations();
test.beforeEach(clearRateLimits);

vacationTests();
onboardingTests();
offlineTests();
collaborationTests();
spitexPlanTests();
documentLinkTests();
invoicesTests();
newsletterTests();
patientContractsTests();
mediaTests();
filesTests();

remoteBookingTests({ api, apiUrl, mailpit, codeFor, practice: physiotherapyTenant, signIn: signInOnDevice });

remoteContractTests({
	api,
	apiUrl,
	mailpit,
	codeFor,
	mailFor,
	password,
	practice: physiotherapyTenant,
	signIn: signInOnDevice,
	partyOps,
});
twoFactorTests();

remoteSyncTests({
	api,
	owner,
	partyOps,
	mailFor,
	password,
	submitLogin,
});
phonesTests();
chatTests();
