export interface SummaryItem {
	label: string;
	value: string;
	detail?: string;
	/** Something to act on, e.g. a missing prescription: tinted, never only by colour (the value says it). */
	tone?: 'default' | 'warning';
	href?: string;
	onclick?: () => void;
}

export type ListView = 'table' | 'cards';

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'accent';
