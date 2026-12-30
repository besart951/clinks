import { maxDocumentBytes } from '@clinks/contracts/workspace-schemas';
import type { SessionId } from '@clinks/domain/ids';
import type { BrowserSession, NotificationPreferences } from '@clinks/domain/tenancy';
import type { InlineFieldSpec } from '@clinks/ui/kit/inline-edit';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { type FormFeedback, FormSubmission } from '../../state/form-submission.svelte.ts';

type ProfileContext = FormFeedback &
	Pick<Workspace, 'changes' | 'run'> & {
		readonly account: Pick<
			Workspace['account'],
			| 'changePassword'
			| 'emailEditable'
			| 'revokeSession'
			| 'sessions'
			| 'setTwoFactor'
			| 'startTwoFactor'
			| 'updateProfile'
		>;
		readonly platform: Pick<Workspace['platform'], 'files'>;
		readonly session: Pick<Workspace['session'], 'reenterTenant' | 'refresh' | 'user'>;
	};

export class ProfileModel {
	#workspace: ProfileContext;
	#saving: FormSubmission;
	firstName = $state('');
	lastName = $state('');
	email = $state('');
	avatarDataUrl = $state<string | null>(null);
	mailSignature = $state('');
	preferences = $state<NotificationPreferences>({ inApp: true, email: true, push: false, digest: 'daily' });
	currentPassword = $state('');
	newPassword = $state('');
	twoFactorCode = $state('');
	twoFactorPassword = $state('');
	twoFactorSecret = $state('');
	recoveryCodes = $state<string[]>([]);
	readonly sessions: Resource<BrowserSession[]>;

	constructor(workspace: ProfileContext) {
		this.#workspace = workspace;
		this.#saving = new FormSubmission(workspace);
		this.sessions = new Resource(workspace.changes, ['sessions'], () => workspace.account.sessions());
	}

	get busy() {
		return this.#saving.busy;
	}

	get fields() {
		return this.#saving.fields;
	}

	set fields(fields: { [field: string]: string }) {
		this.#saving.fields = fields;
	}

	load() {
		const user = this.#workspace.session.user;
		if (!user) return;
		this.firstName = user.firstName;
		this.lastName = user.lastName;
		this.email = user.email;
		this.avatarDataUrl = user.avatarDataUrl;
		this.mailSignature = user.mailSignature ?? '';
		this.preferences = { ...user.notificationPreferences };
	}

	/** The personal details as in-place rows: each saves on its own, with undo. The e-mail is the sign-in with the API. */
	personalFields(): InlineFieldSpec[] {
		const t = (key: string) => this.#workspace.t(key);
		const required = (value: string) => (value.trim() ? null : t('ui.ws.inline.required'));
		return [
			{ key: 'firstName', label: t('ui.ws.field.first_name'), value: this.firstName, validate: required },
			{ key: 'lastName', label: t('ui.ws.field.last_name'), value: this.lastName },
			{
				key: 'email',
				label: t('ui.email'),
				value: this.email,
				kind: 'email',
				mode: this.#workspace.account.emailEditable ? 'edit' : 'readonly',
				validate: required,
			},
			{ key: 'mailSignature', label: t('ui.ws.settings.mail_signature'), value: this.mailSignature, kind: 'textarea' },
		];
	}

	saveField(field: InlineFieldSpec, value: string) {
		const key = field.key as 'firstName' | 'lastName' | 'email' | 'mailSignature';
		const previous = this[key];
		this[key] = value;
		return this.#persist(field.label, () => (this[key] = previous));
	}

	/** A switch or the digest: saved as soon as it changes. */
	setPreferences(patch: Partial<NotificationPreferences>) {
		const previous = { ...this.preferences };
		this.preferences = { ...this.preferences, ...patch };
		return this.#persist(this.#workspace.t('ui.ws.settings.notifications'), () => (this.preferences = previous));
	}

	async setAvatar(file: File | undefined) {
		if (!file) return;
		if (file.size > maxDocumentBytes) {
			this.#workspace.notify.error(this.#workspace.t('error.ws.file_too_large'));
			return;
		}
		const previous = this.avatarDataUrl;
		this.avatarDataUrl = await this.#workspace.platform.files.readAsDataUrl(file);
		await this.#persist(this.#workspace.t('ui.ws.settings.photo'), () => (this.avatarDataUrl = previous));
	}

	#profile() {
		return {
			firstName: this.firstName,
			lastName: this.lastName,
			email: this.email,
			avatarDataUrl: this.avatarDataUrl,
			mailSignature: this.mailSignature,
			notificationPreferences: $state.snapshot(this.preferences),
		};
	}

	/** Saves the profile after one change; a failure puts the value back, «Rückgängig» restores and saves it again. */
	async #persist(label: string, restore: () => void) {
		const { account, session } = this.#workspace;
		const saved = await this.#workspace.run(() => account.updateProfile(this.#profile()), {
			success: 'ui.ws.inline.saved',
			successParams: { field: label },
			undo: async () => {
				restore();
				await account.updateProfile(this.#profile());
				await session.refresh();
			},
		});
		if (saved === null) restore();
		else await session.refresh();
		return saved;
	}

	async changePassword() {
		const ok = await this.#saving.attempt(
			() => this.#workspace.account.changePassword(this.currentPassword, this.newPassword),
			'ui.ws.settings.password_changed',
		);
		if (ok !== null) {
			this.currentPassword = '';
			this.newPassword = '';
		}
		return ok !== null;
	}

	async startTwoFactor() {
		const result = await this.#saving.attempt(() => this.#workspace.account.startTwoFactor());
		this.twoFactorSecret = result?.secret ?? '';
		return result !== null;
	}

	async setTwoFactor(enabled: boolean) {
		const codes = await this.#saving.attempt(
			() =>
				this.#workspace.account.setTwoFactor({ enabled, code: this.twoFactorCode, password: this.twoFactorPassword }),
			enabled ? 'ui.ws.settings.two_factor_enabled' : 'ui.ws.settings.two_factor_disabled',
		);
		if (codes === null) return false;
		this.recoveryCodes = codes;
		this.twoFactorSecret = '';
		this.twoFactorCode = '';
		this.twoFactorPassword = '';
		// A tenant that requires the factor admits this person from now on: fetch its token before the app shows.
		if (enabled) await this.#workspace.session.reenterTenant();
		await this.#workspace.session.refresh();
		return true;
	}

	async revoke(id: SessionId) {
		await this.#workspace.run(() => this.#workspace.account.revokeSession(id), {
			success: 'ui.ws.settings.session_revoked',
		});
	}
}
