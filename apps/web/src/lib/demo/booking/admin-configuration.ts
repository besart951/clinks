import { bookingSettingsInput, bookingTypeInput } from '@clinks/contracts/booking-admin';
import { newId } from '@clinks/domain/ids';
import type { BookingConfiguration } from '../../data/booking/admin.ts';
import { type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import { type DemoBookingStore, starterTypes } from './state.ts';
import { bookingRecipients } from '@clinks/domain/booking';
import type { AdminAccess } from './admin-access.ts';
export type BookingTemplates = (tenantId: string) => Awaited<ReturnType<BookingConfiguration['contractTemplates']>>;
export function configuration(
	{ withState, staff, missing }: Pick<AdminAccess, 'withState' | 'staff' | 'missing'>,
	ctx: RequestContext,
	store: Pick<DemoBookingStore, 'lookup'>,
	templates: BookingTemplates,
): BookingConfiguration {
	return {
		settings: () => withState('booking.manage', (s) => s.settings),
		saveSettings(input) {
			return withState(
				'booking.manage',
				(s, tenant) => {
					const next = bookingSettingsInput.parse(input);
					if (s.settings.revision !== next.revision) throw mockError(ctx, 'conflict', 'error.conflict');

					if (next.defaultContractTemplateId && !templates(tenant).some((t) => t.id === next.defaultContractTemplateId))
						throw mockError(ctx, 'validation', 'error.validation');
					const route = next.slug && store.lookup(next.slug);
					if (route && route !== tenant) throw mockError(ctx, 'conflict', 'error.booking.slug_taken');
					s.settings = {
						...s.settings,
						...next,
						notifyEmails: bookingRecipients(next.notifyEmails),
						revision: s.settings.revision + 1,
					};
					return s.settings;
				},
				'save',
			);
		},
		therapists: () => withState('booking.manage', (_, t) => staff(t)),

		contractTemplates: () => withState('booking.manage', (_, tenant) => templates(tenant)),
		types: () =>
			withState('booking.manage', (s) => s.types.filter((x) => !x.archived).sort((a, b) => a.position - b.position)),
		saveType(input, prev) {
			return withState(
				'booking.manage',
				(s, tenant) => {
					const record = bookingTypeInput.parse(input);
					const eligible = new Set(staff(tenant).map((x) => x.userId));
					if (record.assigneeIds.some((id) => !eligible.has(id))) throw missing();
					const existing = prev ? s.types.find((r) => r.id === prev.id && !r.archived) : null;
					if (prev && !existing) throw missing();
					if (prev && prev.revision !== existing?.revision) throw mockError(ctx, 'conflict', 'error.conflict');
					const row = {
						...record,
						id: existing?.id ?? newId(),
						archived: false,
						revision: (existing?.revision ?? 0) + 1,
					};
					s.types = [...s.types.filter((x) => x.id !== row.id), row];
					return row;
				},
				'save',
			);
		},
		archiveType: (id) =>
			withState(
				'booking.manage',
				(s) => {
					const item = s.types.find((x) => x.id === id);
					if (!item || item.archived) return;
					item.archived = true;
					item.revision++;
				},
				'save',
			),
		seedTypes: () =>
			withState(
				'booking.manage',
				(s) => {
					const seeds = starterTypes(ctx.localize);
					for (const [index, type] of seeds.entries()) {
						if (s.seededTypes.includes(index)) continue;
						s.types.push(type);
						s.seededTypes.push(index);
					}
					return s.types.filter((x) => !x.archived);
				},
				'save',
			),
	};
}
