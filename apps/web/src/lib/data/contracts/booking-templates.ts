import { bookingContractSigner } from '@clinks/domain/contracts';
import type { MockTemplate } from './mock-store.ts';

export function eligibleDemoAgreement(template: MockTemplate) {
	return !template.archived && template.scope === 'physio' && template.version
		? bookingContractSigner(template.version.signerRoles)
		: null;
}
