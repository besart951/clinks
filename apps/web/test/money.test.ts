import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { Rappen } from '@clinks/domain/records';
import { formatMoney } from '../src/lib/i18n/money.ts';

const chf = (locale: string) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'CHF' });
const rappen = (amount: number) => amount as Rappen;

test('writes a negative amount with the minus in front of the currency', () => {
	assert.equal(formatMoney(chf('de-CH'), rappen(-24454)), '−\u00a0CHF\u00a0244.54');
	assert.equal(formatMoney(chf('en-US'), rappen(-24454)), '−\u00a0CHF\u00a0244.54');
});

test('leaves positive amounts and zero as the locale writes them', () => {
	// The thousands separator differs between ICU versions, so compare with the locale's own output.
	assert.equal(formatMoney(chf('de-CH'), rappen(317015)), chf('de-CH').format(3170.15));
	assert.equal(formatMoney(chf('de-CH'), rappen(0)), 'CHF\u00a00.00');
	assert.equal(formatMoney(chf('de-CH'), rappen(-0)), 'CHF\u00a00.00');
});
