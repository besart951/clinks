#!/usr/bin/env node
// Input: one JSON array on stdin from private accounting. Values are period-to-date Swiss rappen.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const categories = ['storage', 'delivery', 'encoding', 'backup'];
const cents = (value) => Number.isSafeInteger(value) && value >= 0;

export function summarize(rows, warning = 70, critical = 90) {
	if (
		!Array.isArray(rows) ||
		!Number.isInteger(warning) ||
		!Number.isInteger(critical) ||
		warning < 1 ||
		warning >= critical ||
		critical > 100
	)
		throw Error('Invalid rows or warning thresholds');
	const seen = new Set();
	return rows.map(({ tenantId, month, budgetRappen, costsRappen }) => {
		const key = tenantId + '/' + month;
		if (
			!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(tenantId) ||
			!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
			seen.has(key) ||
			!cents(budgetRappen) ||
			budgetRappen === 0 ||
			!costsRappen ||
			Object.keys(costsRappen).length !== categories.length ||
			!categories.every((category) => cents(costsRappen[category]))
		)
			throw Error('Invalid tenant, month, budget or cost breakdown');
		seen.add(key);
		const spentRappen = categories.reduce((total, category) => total + costsRappen[category], 0);
		if (!cents(spentRappen)) throw Error('Total exceeds safe integer range');
		const above = (limit) => BigInt(spentRappen) * 100n >= BigInt(budgetRappen) * BigInt(limit);
		return {
			tenantId,
			month,
			budgetRappen,
			spentRappen,
			level: above(critical) ? 'critical' : above(warning) ? 'warning' : 'ok',
		};
	});
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const report = summarize(
			JSON.parse(readFileSync(0, 'utf8')),
			Number(process.env.MEDIA_WARN_PCT ?? 70),
			Number(process.env.MEDIA_CRITICAL_PCT ?? 90),
		);
		console.log(JSON.stringify(report));
		process.exitCode = report.some((row) => row.level === 'critical')
			? 2
			: Number(report.some((row) => row.level === 'warning'));
	} catch {
		console.error('Invalid private cost report. Expected one valid breakdown per tenant and month.');
		process.exitCode = 3;
	}
}
