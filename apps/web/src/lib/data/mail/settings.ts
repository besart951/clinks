import type { MailDomainView, MailSenderInput, MailSenderView, MailSettingsView } from '@clinks/contracts/mail';
import type { DomainPurpose } from '@clinks/domain/mail-domains';
import type { AppointmentMailSettings } from '@clinks/domain/appointment-mail';
import type { ApiRequests } from '../http.ts';

/** Settings › E-Mail: sender domains and addresses, on the API. */
export class RemoteMailSettings implements MailSettingsService {
	readonly #client: ApiRequests;
	constructor(client: ApiRequests) {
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

export interface MailDomainSettings {
	addDomain(input: { domain: string; purpose: DomainPurpose }): Promise<MailDomainView>;
	checkDomain(id: string): Promise<MailDomainView>;
	removeDomain(id: string): Promise<void>;
}
export interface MailSenderSettings {
	saveSender(id: string | null, input: MailSenderInput): Promise<MailSenderView>;
	removeSender(id: string): Promise<void>;
}
export interface AppointmentMailGateway {
	appointmentMail(): Promise<AppointmentMailSettings>;
	saveAppointmentMail(input: AppointmentMailSettings): Promise<void>;
}
export interface MailAdministration extends MailDomainSettings, MailSenderSettings {
	settings(): Promise<MailSettingsView>;
	rotateFilingAddress(): Promise<MailSettingsView>;
}
export type MailSettingsService = MailAdministration & AppointmentMailGateway;
