/** What a Rückforderungsbeleg prints beyond the invoice: the parties of the case and its data. */
export interface PdfReclaim {
	billingMode: string;
	biller: { name: string; gln: string; zsr: string };
	provider: { name: string; gln: string; zsr: string };
	patient: { name: string; address: string[]; birthdate: string; ahv: string; insuredId: string };
	insurer: string;
	law: string;
	reason: string;
	period: string;
	canton: string;
	referrer: string;
	diagnosis: string;
}

/** The labels of the slip, already translated. */
export type ReclaimLabels = Record<
	| 'biller'
	| 'provider'
	| 'patient'
	| 'insurer'
	| 'billingMode'
	| 'law'
	| 'reason'
	| 'period'
	| 'canton'
	| 'referrer'
	| 'diagnosis'
	| 'birthdate'
	| 'ahv'
	| 'insuredId'
	| 'date'
	| 'tariff'
	| 'code'
	| 'description'
	| 'quantity'
	| 'points'
	| 'pointValue'
	| 'amount',
	string
>;
