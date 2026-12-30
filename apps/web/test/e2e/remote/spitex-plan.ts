import { api, codeFor, mailFor } from '../remote-http.ts';
import { password } from '../remote-access.ts';
import { newId } from '@clinks/domain/ids';
import { expect } from '@playwright/test';
import { test } from './devices.ts';
import { partyOps } from './contact-rows.ts';

export function spitexPlanTests() {
	test(
		'releases the Spitex plan: staff get their own visits on their device, and lose them again',
		{ tag: ['@spitex', '@sync'] },
		async ({ openDevice }) => {
			test.setTimeout(180_000);
			const stamp = Date.now();
			const plannerEmail = `plan-${stamp}@example.ch`;
			const staffEmail = `staff-${stamp}@example.ch`;
			const write = (token: string, ops: unknown[]) => api('POST', '/sync/write', { token, body: { ops } });

			// A planner with a Spitex tenant, a role that only sees its own visits, and one staff member in it.
			const signUp = await api<{ verificationId: string }>('POST', '/auth/sign-up', {
				body: { firstName: 'Paula', lastName: 'Planerin', email: plannerEmail, password },
			});
			const verified = await api<{ accessToken: string }>('POST', '/auth/verify-email', {
				body: { verificationId: signUp.verificationId, code: await codeFor(plannerEmail) },
			});
			const tenant = await api<{ tenantId: string }>('POST', '/tenants', {
				token: verified.accessToken,
				body: { name: 'Spitex Freigabe', industry: 'spitex', modules: ['spitex', 'planner'] },
			});
			const planner = (
				await api<{ accessToken: string }>('POST', '/me/tenant', {
					token: verified.accessToken,
					body: { tenantId: tenant.tenantId },
				})
			).accessToken;
			const plannerId = (await api<{ user: { id: string } }>('GET', '/me', { token: planner })).user.id;
			const role = await api<{ id: string }>('POST', '/tenant/roles', {
				token: planner,
				body: { id: null, name: 'Spitex-Mitarbeitende', permissions: ['spitex.own.read'] },
			});
			await api('POST', '/tenant/invitations', { token: planner, body: { email: staffEmail, roleId: role.id } });
			const invitation = /invitation\/([A-Za-z0-9_%-]+)/.exec(await mailFor(staffEmail, /Einladung/))![1];
			await api('POST', `/invitations/${invitation}/accept`, {
				body: { firstName: 'Stefan', lastName: 'Staff', password },
			});
			const staffToken = (
				await api<{ session: { accessToken: string } }>('POST', '/auth/sign-in', {
					body: { email: staffEmail, password },
				})
			).session.accessToken;
			const staffId = (await api<{ user: { id: string } }>('GET', '/me', { token: staffToken })).user.id;

			// Next week: one client and one visit for the staff member, still a draft.
			const monday = new Date();
			monday.setUTCDate(monday.getUTCDate() + ((8 - monday.getUTCDay()) % 7 || 7));
			const weekStart = monday.toISOString().slice(0, 10);
			const tuesday = new Date(`${weekStart}T09:00:00.000Z`);
			tuesday.setUTCDate(tuesday.getUTCDate() + 1);
			const [clientId, visitId, releaseId] = [newId<string>(), newId<string>(), newId<string>()];
			const [doctorId, insurerId] = [newId<string>(), newId<string>()];
			const link = (linkedId: string, kind: string) => ({
				op: 'PUT',
				table: 'party_links',
				id: newId<string>(),
				data: { party_id: clientId, linked_party_id: linkedId, kind, role: 'client', note: '' },
			});
			await write(planner, [
				...partyOps(clientId, {
					firstName: 'Rosa',
					lastName: 'Klientin',
					email: 'rosa@example.ch',
					phone: '+41 32 555 01 01',
					address: { street: 'Seeweg', houseNumber: '5', zip: '3250', city: 'Lyss' },
					notes: 'Nur für die Planung',
				}),
				{ op: 'PUT', table: 'party_roles', id: newId<string>(), data: { party_id: clientId, role: 'client' } },
				...partyOps(doctorId, { firstName: 'Dr. med. Remo', lastName: 'Arzt', phone: '+41 32 555 09 09' }),
				...partyOps(insurerId, { organization: 'Geheime Kasse' }),
				link(doctorId, 'gp'),
				link(insurerId, 'insurer'),
				{
					op: 'PUT',
					table: 'appointments',
					id: visitId,
					data: {
						title: 'Rosa Klientin',
						kind: 'spitex',
						status: 'planned',
						party_id: clientId,
						assignee_id: staffId,
						starts_at: tuesday.toISOString(),
						ends_at: new Date(tuesday.getTime() + 45 * 60_000).toISOString(),
						location: '',
						notes: 'Schlüssel beim Nachbarn',
						service: 'basic_care',
					},
				},
			]);

			const staff = await openDevice(staffEmail);
			await staff.goto(`/#/visits?week=${weekStart}`);
			const pending = staff.getByText(/Der Plan für KW \d+ ist noch in Arbeit/);
			const visit = staff.getByRole('listitem').filter({ hasText: 'Rosa Klientin' });
			await expect(pending).toBeVisible({ timeout: 30_000 });
			await expect(staff.getByRole('status', { name: 'Sync-Status' })).toContainText('Alles gespeichert', {
				timeout: 30_000,
			});
			await expect(visit).toHaveCount(0);

			// The planner sees the draft in the plan.
			const plan = await openDevice(plannerEmail);
			await plan.goto(`/#/spitex?date=${tuesday.toISOString().slice(0, 10)}`);
			const status = plan.getByRole('status').filter({ hasText: /KW \d+ ·/ });
			await expect(status).toContainText('Entwurf', { timeout: 30_000 });
			await expect(plan.getByRole('button', { name: /Rosa Klientin/ }).first()).toBeVisible({ timeout: 30_000 });

			// Released: the visit arrives on the staff member's device with what they need of the client, and a mail goes out.
			await write(planner, [
				{
					op: 'PUT',
					table: 'spitex_week_releases',
					id: releaseId,
					data: { week_start: weekStart, released_by: plannerId },
				},
			]);
			await expect(visit).toBeVisible({ timeout: 30_000 });
			await expect(visit).toContainText('Seeweg 5, 3250 Lyss');
			await expect(visit).toContainText('+41 32 555 01 01');
			await expect(visit).toContainText('Schlüssel beim Nachbarn');
			// Whom to call comes along: the GP with the number, but not the insurer.
			await expect(visit).toContainText('Dr. med. Remo Arzt');
			await expect(visit).toContainText('+41 32 555 09 09');
			await expect(staff.getByText('Geheime Kasse')).toHaveCount(0);
			await expect(status).toContainText('Freigegeben', { timeout: 30_000 });
			const mail = await mailFor(staffEmail, /Dein Einsatzplan für KW \d+ ist da/);
			expect(mail).toContain(`/#/visits?week=${weekStart}`);
			expect(mail).not.toContain('Rosa');
			// Nothing else of the client reached the device: no contacts, no plan.
			await staff.goto('/#/contacts');
			await expect(staff.getByText('Kein Zugriff')).toBeVisible();
			await staff.goto(`/#/visits?week=${weekStart}`);
			await expect(visit).toBeVisible();

			// Given to someone else, it leaves the device; given back, it returns.
			await write(planner, [{ op: 'PATCH', table: 'appointments', id: visitId, data: { assignee_id: plannerId } }]);
			await expect(staff.getByText('Keine Einsätze in dieser Woche')).toBeVisible({ timeout: 30_000 });
			// Listing a reserve must not return the client to the staff device until a planner actually confirms takeover.
			await plan
				.getByRole('grid', { name: /Paula Planerin/ })
				.getByRole('button', { name: /Rosa Klientin/ })
				.dblclick();
			await plan
				.getByRole('dialog', { name: 'Termin bearbeiten' })
				.getByRole('button', { name: 'Springer-Reserve' })
				.click();
			const reserve = plan.getByRole('dialog', { name: 'Springer-Reserve' });
			await reserve.getByRole('button', { name: 'Reserve festlegen' }).click();
			await reserve.getByRole('combobox', { name: 'Person hinzufügen' }).click();
			await plan.getByRole('option', { name: /Stefan Staff/ }).click();
			await reserve.getByRole('button', { name: 'Speichern' }).click();
			await expect(reserve.getByRole('listitem')).toContainText('Als Nächstes');
			await expect(visit).toHaveCount(0);
			await expect(staff.getByRole('button', { name: 'Springer-Reserve' })).toHaveCount(0);
			await reserve.getByRole('button', { name: 'Übernahme bestätigen' }).click();
			await plan
				.getByRole('dialog', { name: 'Übernahme bestätigen' })
				.getByRole('button', { name: 'Übernahme bestätigen' })
				.click();
			await expect(reserve.getByRole('listitem')).toContainText('Übernahme bestätigt');
			await expect(visit).toBeVisible({ timeout: 30_000 });
			await expect(visit).toContainText('Geändert');

			// Withdrawn: the week is a draft again and gone from the device.
			await write(planner, [{ op: 'DELETE', table: 'spitex_week_releases', id: releaseId }]);
			await expect(pending).toBeVisible({ timeout: 30_000 });
			await expect(visit).toHaveCount(0);
			await expect(status).toContainText('Entwurf', { timeout: 30_000 });
		},
	);
}
