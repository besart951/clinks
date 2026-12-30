// A contact's language and newsletter status.

/** The languages a contact can be addressed in; a new one needs its name in the catalog (`ui.ws.language.*`). */
export const contactLanguages = ['de', 'fr', 'it', 'en'] as const;

export type ContactLanguage = (typeof contactLanguages)[number];

export function isContactLanguage(value: unknown): value is ContactLanguage {
	return typeof value === 'string' && (contactLanguages as readonly string[]).includes(value);
}

export const newsletterStatuses = ['none', 'pending', 'subscribed', 'unsubscribed'] as const;

export type NewsletterStatus = (typeof newsletterStatuses)[number];
