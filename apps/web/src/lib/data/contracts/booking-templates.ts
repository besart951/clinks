import type { MockTemplate } from './mock-store.ts';

/** Booking can supply the verified patient's identity for one required external role. */
export function eligibleDemoAgreement(template: MockTemplate) {
	const required = template.version?.signerRoles.filter((s) => s.required);
	return !template.archived && template.scope === 'physio' && required?.length === 1 && required[0].kind === 'external'
		? required[0]
		: null;
}
