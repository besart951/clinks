import { api, mailFor } from '../remote-http.ts';
import { registerPracticeOwner, password } from '../remote-access.ts';

let practiceOwner: Promise<string> | undefined;
export function owner() {
	return (practiceOwner ??= registerPracticeOwner());
}

export async function practiceInvitation(email: string, name: string) {
	// Each scenario gets an independent practice and clinician from one verified provisioner.
	const provisioner = await owner();
	const tenant = await api<{ tenantId: string }>('POST', '/tenants', {
		token: provisioner,
		body: { name, industry: 'physio', modules: ['physio', 'finance'] },
	});
	const { accessToken } = await api<{ accessToken: string }>('POST', '/me/tenant', {
		token: provisioner,
		body: { tenantId: tenant.tenantId },
	});
	const { roles } = await api<{ roles: { id: string; kind: string }[] }>('GET', '/tenant/team', { token: accessToken });
	const admin = roles.find((role) => role.kind === 'administrator');
	if (!admin) throw new Error('Practice is missing its administrator role');
	await api('POST', '/tenant/invitations', { token: accessToken, body: { email, roleId: admin.id } });
	const invitation = /invitation\/([A-Za-z0-9_%-]+)/.exec(await mailFor(email, /Einladung/))?.[1];
	if (!invitation) throw new Error('Practice invitation is missing its acceptance link');
	return invitation;
}

export async function physiotherapyTenant(email: string, name: string) {
	const invitation = await practiceInvitation(email, name);
	const accepted = await api<{ session: { accessToken: string } }>('POST', `/invitations/${invitation}/accept`, {
		body: { firstName: 'Fritz', lastName: 'Finanz', password },
	});
	return accepted.session.accessToken;
}
