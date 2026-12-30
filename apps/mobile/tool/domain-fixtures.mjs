import { maxStoredRappen } from '../../../packages/domain/src/finance/money.ts';
import { defaultWeeklyTargetMinutes, weeklyTargetOn, dayBalance } from '../../../packages/domain/src/time/work-time.ts';
import { renderVitalFields, renderVitalCases } from './vitals.mjs';
export function writeDomainFixtures(emit) {
	emit(
		'domain/finance/money.g.dart',
		`// Generated from @clinks/domain/money.\nconst maxStoredRappen = ${maxStoredRappen};\n`,
	);

	emit('domain/care/limits.g.dart', renderVitalFields());
	emit('../test/vital_cases.g.dart', renderVitalCases());
	const schedule = [
		{ validFrom: '2026-04-01', weeklyTargetMinutes: 2016 },
		{ validFrom: '2026-01-01', weeklyTargetMinutes: 2400 },
	];
	const days = [
		['2026-01-05', [], false],
		['2025-12-29', schedule, false],
		['2026-04-01', schedule, false],
		['2026-04-02', schedule, true],
		['2026-04-04', schedule, false],
	];
	emit(
		'domain/time/time_rules.g.dart',
		`// Generated from @clinks/domain/work-time.\nconst defaultWeeklyTargetMinutes = ${defaultWeeklyTargetMinutes};\n`,
	);
	const cases = days.map(([date, targets, off]) => {
		const expected = dayBalance(
			date,
			off ? { kind: 'off', half: false } : undefined,
			[],
			weeklyTargetOn(targets, date),
			date + 'T12:00:00Z',
		).target;
		const periods = targets.map(
			({ validFrom, weeklyTargetMinutes }) => `(from: '${validFrom}', weekly: ${weeklyTargetMinutes})`,
		);
		return `  (date: '${date}', targets: <TargetPeriod>[${periods.join(', ')}], off: ${off}, expected: ${expected}),`;
	});
	emit(
		'../test/time_cases.g.dart',
		`// Generated from @clinks/domain/work-time.\nimport 'package:clinks_mobile/domain/time/work_time.dart';\n\nconst targetCases = [\n${cases.join('\n')}\n];\n`,
	);
}
