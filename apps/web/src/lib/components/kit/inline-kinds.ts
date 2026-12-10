import type { HTMLInputAttributes } from 'svelte/elements';
import type { InlineFieldKind } from '@clinks/ui/kit/inline-edit';
import {
	formatAhv,
	formatChf,
	formatGln,
	formatPercent,
	formatPhone,
	formatZsr,
	isValidAhv,
	parseChf,
	parsePercent,
	parsePhone,
} from '@clinks/domain/formats';
import { compactIban, formatIban } from '@clinks/domain/qr-bill';

/**
 * How an inline field of a formatted kind edits, the same way as its form input (`AhvInput`, `PhoneInput`,
 * `MoneyInput` …): the keyboard it asks for, the grouping while typing, the stored form it saves and the problem it
 * reports by itself. Field-specific rules (a fee limit, «no QR-IBAN here») stay in the field's own `validate`.
 */
export interface InlineKind {
	input: Pick<HTMLInputAttributes, 'inputmode' | 'autocapitalize' | 'maxlength' | 'placeholder'> & {
		type?: 'text' | 'tel';
	};
	/** Grouping applied while typing at the end of the field. */
	typing?: (value: string) => string;
	/** The stored form of a draft; a draft that cannot be read stays as typed, for `problem` to report. */
	normalize?: (value: string) => string;
	/** A message key when the normalised draft is not a value of this kind; empty drafts are always fine. */
	problem?: (value: string) => string | null;
	/** The read view of a stored value. */
	display?: (value: string) => string;
	/** Text in front of (`prefix`) or after (`suffix`) the input and the value. */
	prefix?: string;
	suffix?: string;
	mono?: boolean;
	/** Shown masked until revealed, like the `masked` kind. */
	masked?: boolean;
}

const readable =
	<T>(parse: (value: string) => T | null, format: (parsed: T) => string) =>
	(value: string): string => {
		const parsed = parse(value);
		return parsed === null ? value : format(parsed);
	};

export const inlineKinds = {
	ahv: {
		input: { inputmode: 'numeric', maxlength: 16, placeholder: '756.0000.0000.00' },
		typing: formatAhv,
		normalize: formatAhv,
		problem: (value) => (isValidAhv(value) ? null : 'ui.ws.field.ahv_invalid'),
		mono: true,
		masked: true,
	},
	phone: {
		input: { type: 'tel', inputmode: 'tel' },
		normalize: readable(parsePhone, (phone) => formatPhone(phone.e164)),
		problem: (value) => (parsePhone(value) ? null : 'ui.ws.field.phone_invalid'),
	},
	money: {
		input: { inputmode: 'decimal' },
		normalize: readable(parseChf, formatChf),
		problem: (value) => (parseChf(value) === null ? 'ui.ws.field.money_invalid' : null),
		display: (value) => `CHF ${value}`,
		prefix: 'CHF',
	},
	percent: {
		input: { inputmode: 'decimal' },
		normalize: readable(parsePercent, formatPercent),
		problem: (value) => (parsePercent(value) === null ? 'ui.ws.field.percent_invalid' : null),
		display: (value) => `${value} %`,
		suffix: '%',
	},
	iban: {
		input: { autocapitalize: 'characters', maxlength: 42 },
		typing: formatIban,
		// Stored without spaces, shown in groups of four.
		normalize: compactIban,
		display: formatIban,
		mono: true,
	},
	gln: {
		input: { inputmode: 'numeric', maxlength: 13 },
		typing: formatGln,
		normalize: formatGln,
		mono: true,
	},
	zsr: {
		input: { autocapitalize: 'characters', maxlength: 7, placeholder: 'C123456' },
		typing: formatZsr,
		normalize: formatZsr,
		mono: true,
	},
} as const satisfies Partial<Record<InlineFieldKind, InlineKind>>;

export type FormattedKind = keyof typeof inlineKinds;

export function isFormattedKind(kind: InlineFieldKind): kind is FormattedKind {
	return kind in inlineKinds;
}

/** The kind's rules for `kind`, or `null` for the plain kinds (text, date, select …). */
export function inlineKind(kind: InlineFieldKind): InlineKind | null {
	return isFormattedKind(kind) ? inlineKinds[kind] : null;
}
