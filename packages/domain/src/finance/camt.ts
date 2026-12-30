import { maxStoredRappen } from './money.ts';
import { type XmlNode, CamtError, emptyNode, child, children, text, parseXml } from './camt-xml.ts';
import type { CalendarDate, Rappen } from '../shared/records.ts';

export { CamtError } from './camt-xml.ts';
export { invoiceReferences, matchCredit, creditMatcher, suggestInvoices, paymentSuggestions } from './camt-payments.ts';

/**
 * Credits from an ISO 20022 bank file: camt.054 (debit/credit notification) and camt.053 (statement), as Swiss banks
 * deliver them for QR bills. Only booked credits are read; debits, reversals and pending entries are left out.
 */
export interface BankCredit {
	/** The bank's reference of the entry (AcctSvcrRef), so the same file booked twice books nothing twice. */
	bankRef: string;
	date: CalendarDate;
	amount: Rappen;
	currency: string;
	/** QR reference or Creditor Reference without spaces; '' when the payer gave none. */
	reference: string;
	debtor: string;
	/** Unstructured message of the payer. */
	info: string;
}

export interface BankFile {
	kind: 'camt.053' | 'camt.054';
	credits: BankCredit[];
}

/** Parses a camt.053 or camt.054 file; throws `CamtError` for anything else. */
export function parseCamt(xml: string): BankFile {
	const root = parseXml(xml);
	const document = root.name === 'Document' ? root : null;
	const notification = document && child(document, 'BkToCstmrDbtCdtNtfctn');
	const statement = document && child(document, 'BkToCstmrStmt');
	if (!notification && !statement) throw new CamtError('not_camt');
	const reports = notification ? children(notification, 'Ntfctn') : children(statement!, 'Stmt');
	const credits = reports.flatMap((report) => children(report, 'Ntry').flatMap(creditsForEntry));
	return { kind: notification ? 'camt.054' : 'camt.053', credits };
}

function creditsForEntry(entry: XmlNode) {
	if (text(entry, 'CdtDbtInd') !== 'CRDT' || text(entry, 'RvslInd') === 'true') return [];
	const status = text(entry, 'Sts', 'Cd') || text(entry, 'Sts');
	if (status && status !== 'BOOK') return [];
	const date = (text(entry, 'BookgDt', 'Dt') || text(entry, 'ValDt', 'Dt') || text(entry, 'BookgDt', 'DtTm')).slice(
		0,
		10,
	);
	const entryRef = text(entry, 'AcctSvcrRef') || text(entry, 'NtryRef');
	const details = children(entry, 'NtryDtls').flatMap((group) => children(group, 'TxDtls'));
	const items = details.length > 0 ? details : [entry];
	const credits: BankCredit[] = [];
	items.forEach((item, index) => {
		if (details.length > 0) {
			const ind = text(item, 'CdtDbtInd');
			if ((ind && ind !== 'CRDT') || text(item, 'RvslInd') === 'true') return;
		}
		const amountNode =
			child(item, 'Amt') ??
			child(item, 'AmtDtls', 'TxAmt', 'Amt') ??
			(details.length <= 1 ? child(entry, 'Amt') : null);
		if (!amountNode) {
			if (details.length > 1) throw new CamtError('incomplete');
			return;
		}
		const bankRef = text(item, 'Refs', 'AcctSvcrRef') || (entryRef ? `${entryRef}/${index + 1}` : '');
		if (!bankRef || !isBookingDate(date)) throw new CamtError('incomplete');
		const reference = text(item, 'RmtInf', 'Strd', 'CdtrRefInf', 'Ref');
		credits.push({
			bankRef,
			date,
			amount: toRappen(amountNode.text),
			currency: amountNode.attributes.Ccy ?? '',
			reference: normalizeReference(reference),
			debtor: text(item, 'RltdPties', 'Dbtr', 'Nm') || text(item, 'RltdPties', 'Dbtr', 'Pty', 'Nm'),
			info: children(child(item, 'RmtInf') ?? emptyNode, 'Ustrd')
				.map((node) => node.text)
				.join(' ')
				.trim(),
		});
	});
	return credits;
}

function isBookingDate(value: string) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
	const day = new Date(value + 'T00:00:00Z');
	return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

export function normalizeReference(reference: string) {
	return reference.replace(/\s+/g, '').toUpperCase();
}

function toRappen(value: string) {
	const trimmed = value.trim();
	if (!/^\d+(?:\.\d{1,2})?$/u.test(trimmed)) throw new CamtError('incomplete');
	const [francs, cents = ''] = trimmed.split('.');
	const amount = Number(francs) * 100 + Number(cents.padEnd(2, '0'));
	// The bank ledger stores a positive, signed 32-bit count of Rappen.
	if (amount <= 0 || amount > maxStoredRappen) throw new CamtError('incomplete');
	return amount;
}
