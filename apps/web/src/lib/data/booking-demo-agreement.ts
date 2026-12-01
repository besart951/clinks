import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { browserStorage } from '../platform/web-storage.ts';
import { issueVerifiedDemoAgreement } from './mock-physio-contracts.ts';
export interface BookingAgreementInput {
	tenantId: string;
	templateId: string;
	patientId: string;
	patientName: string;
	requestId: string;
	email: string;
	practiceName: string;
}
export async function issueBookingAgreement(input: BookingAgreementInput): Promise<string | null> {
	const token = await issueVerifiedDemoAgreement(browserStorage(), input);
	return token ? webLink(location.href, publicRoutes.physioSign(token)) : null;
}
