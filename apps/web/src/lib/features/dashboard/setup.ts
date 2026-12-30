import { teamOnly } from '../contacts/contact-roles.ts';
import { type DashboardRows } from './queries.ts';

export interface SetupStep {
	key: 'logo' | 'contact' | 'appointment' | 'invoice' | 'team' | 'payment';
	done: boolean;
	path: string;
}

export function setupSteps({ tenant, contacts, appointments, invoices, members, access }: DashboardRows): SetupStep[] {
	const setup: SetupStep[] = [{ key: 'logo', done: tenant.logoDataUrl !== null, path: '/settings' }];
	if (access.addContact)
		// Everyone in the team is a party as well: the step is done with the first contact from outside.
		setup.push({ key: 'contact', done: contacts.some((contact) => !teamOnly(contact)), path: '/contacts?new=1' });
	if (access.agenda === '/calendar' && access.writeCalendar)
		setup.push({ key: 'appointment', done: appointments.length > 0, path: '/calendar?new=1' });
	if (access.addInvoice) setup.push({ key: 'invoice', done: invoices.length > 0, path: '/finance/invoices/new' });
	if (access.team)
		setup.push({
			key: 'team',
			done: members === null || members.members.length > 1 || members.invitations.length > 0,
			path: '/settings/team',
		});
	if (access.billing) setup.push({ key: 'payment', done: tenant.paymentMethod !== null, path: '/settings/billing' });

	return setup;
}
