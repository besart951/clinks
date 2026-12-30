import type { Locale } from '@clinks/i18n-types/catalog';
import type { Workspace } from '../../workspace-context.ts';

type LocaleContext = {
	readonly account: Pick<Workspace['account'], 'updateProfile'>;
	readonly i18n: Pick<Workspace['i18n'], 'setLocale'>;
	readonly session: Pick<Workspace['session'], 'user'>;
};

/** Switches the language now and, once signed in, keeps it in the profile for the next sign-in. */
export async function chooseLocale(workspace: LocaleContext, locale: Locale) {
	workspace.i18n.setLocale(locale);
	if (workspace.session.user) await workspace.account.updateProfile({ locale }).catch(() => undefined);
}
