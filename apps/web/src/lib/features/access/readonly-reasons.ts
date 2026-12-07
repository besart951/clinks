import type { ReadonlyReason } from '@clinks/domain/field-mode';
import type { ProductTranslationKey } from '@clinks/i18n-types';

/** Why a value is shown as text: said in the lock's toggletip next to it. */
export const readonlyReasonLabels = {
	right: 'ui.ws.readonly.right',
	self: 'ui.ws.readonly.self',
	last_admin: 'ui.ws.readonly.last_admin',
} satisfies Record<ReadonlyReason, ProductTranslationKey>;
