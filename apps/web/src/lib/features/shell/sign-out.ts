import type { ConfirmRequest } from '../../state/confirmation.ts';
import type { TranslationParams } from '../../i18n/translator.svelte.ts';
import type { Session } from '../../session/session.svelte.ts';

export interface SignOutWorkspace {
	t: (key: string, params?: TranslationParams) => string;
	notify: { error: (message: string) => unknown };
	session: Pick<Session, 'scopeVersion' | 'signOut'>;
}

/** The session counts pending work after closing the gate to new writes.
 * A confirmation covers at most that count and only in the same workspace. */
export async function requestSignOut(
	{ session, notify, t }: SignOutWorkspace,
	afterSignOut: () => Promise<void>,
): Promise<ConfirmRequest | null> {
	const version = session.scopeVersion;
	const proceed = async (discard: number) => {
		const refusal = await session.signOut({ version, discard });
		if (!refusal) await afterSignOut();
		else if ('unavailable' in refusal) notify.error(t('error.ws.unavailable'));
		else if (discard) notify.error(t('error.ws.sync.pending_upload'));
		else return refusal.pending;
	};
	const pending = await proceed(0);
	if (!pending) return null;
	return {
		title: t('ui.ws.sync.discard_title'),
		description: t('ui.ws.sync.confirm_discard', { count: pending }),
		confirmLabel: t('ui.sign_out'),
		destructive: true,
		onConfirm: async () => {
			await proceed(pending);
		},
	};
}
