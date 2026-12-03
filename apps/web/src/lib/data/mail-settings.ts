import type { MailDomainView, MailSenderInput, MailSenderView, MailSettingsView } from '@clinks/contracts/mail';
import type { DomainPurpose } from '@clinks/domain/mail-domains';
import type { AppointmentMailSettings } from '@clinks/domain/appointment-mail';
import type { ApiClient } from './api-client.ts';

/** Settings › E-Mail: sender domains and addresses, on the API. */
export class RemoteMailSettings {
	readonly #client: ApiClient;
	constructor(client: ApiClient) {
		this.#client = client;
	}

	settings(): Promise<MailSettingsView> {
		return this.#client.request<MailSettingsView>('GET', '/mail/settings');
	}

	addDomain(input: { domain: string; purpose: DomainPurpose }): Promise<MailDomainView> {
		return this.#client.request<MailDomainView>('POST', '/mail/domains', input);
	}

	checkDomain(id: string): Promise<MailDomainView> {
		return this.#client.request<MailDomainView>('POST', `/mail/domains/${id}/check`, {});
	}

	removeDomain(id: string): Promise<void> {
		return this.#client.request<void>('DELETE', `/mail/domains/${id}`);
	}

	saveSender(id: string | null, input: MailSenderInput): Promise<MailSenderView> {
		return this.#client.request<MailSenderView>('POST', id ? `/mail/senders/${id}` : '/mail/senders', input);
	}

	rotateFilingAddress(): Promise<MailSettingsView> {
		return this.#client.request<MailSettingsView>('POST', '/mail/filing-address', {});
	}

	removeSender(id: string): Promise<void> {
		return this.#client.request<void>('DELETE', `/mail/senders/${id}`);
	}

	appointmentMail(): Promise<AppointmentMailSettings> {
		return this.#client.request<AppointmentMailSettings>('GET', '/mail/appointment-settings');
	}

	saveAppointmentMail(input: AppointmentMailSettings): Promise<void> {
		return this.#client.request<void>('POST', '/mail/appointment-settings', input);
	}
}

/** The screens' view of it: `RemoteMailSettings` on the API, `MockMailSettings` in the demo. */
export type MailSettingsService = Pick<RemoteMailSettings, keyof RemoteMailSettings>;
