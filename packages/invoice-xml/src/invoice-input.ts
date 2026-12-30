import type { Address } from '@clinks/domain/address';

/** A person on the invoice: name and postal address; `salutation` as written («Frau», «Herr»). */
export interface XmlPerson {
	familyname: string;
	givenname: string;
	salutation?: string;
	address: Address;
}

/** One service: tariff type and code, quantity, day, who gave it, points (`unit`) times point value (`unitFactor`). */
export interface XmlService {
	tariffType: string;
	code: string;
	name: string;
	quantity: number;
	date: string;
	providerGln: string;
	/** Taxpunkte, or the price in CHF for lines billed in francs. */
	unit: number;
	/** Taxpunktwert in CHF; 1 for lines billed in francs. */
	unitFactor: number;
	/** In CHF. */
	amount: number;
	vatRate: number;
}

/** Everything a generalInvoice 5.0 request for physiotherapy needs, already checked and in CHF. */
export interface GeneralInvoiceInput {
	/** Unique per request; the invoice id without dashes. */
	guid: string;
	/** The invoice number. */
	requestId: string;
	/** Unix seconds and ISO date of issuing. */
	timestamp: number;
	date: string;
	language: 'de' | 'fr' | 'it';
	modus: 'production' | 'test';
	billingMode: 'tiers_garant' | 'tiers_payant';
	biller: { gln: string; zsr: string; company: string; address: Address };
	provider: { gln: string; zsr: string; person: XmlPerson };
	patient: { gender: 'male' | 'female'; birthdate: string; ssn: string; person: XmlPerson };
	/** The insurer: the debitor and recipient under tiers payant. */
	insurer: { gln: string; name: string; address: Address };
	referrer: { gln: string; person: XmlPerson } | null;
	law: { type: 'KVG' | 'UVG' | 'IVG' | 'MVG' | 'VVG'; insuredId: string; caseDate: string | null };
	treatment: { dateBegin: string; dateEnd: string; canton: string; reason: string; diagnosis: string };
	services: XmlService[];
	/** In CHF. */
	balance: { amount: number; prepaid: number; due: number };
	/** A QR reference (27 digits) goes as esrQR, a creditor reference (RF…) or none as esrQRRed. */
	payment: { iban: string; reference: string; creditor: string; address: Address; days: number };
}

/** Where the placeholder GLN stands when a party has none, as the Forum Datenaustausch examples use it. */
export const unknownGln = '2000000000000';
