import {
	defaultVitalLimits,
	vitalScales,
	vitalFields,
	vitalWarnings,
} from '../../../packages/domain/src/spitex/care-record.ts';

// The mobile form records the six observations shown in the visit history.
const observations = vitalFields.filter((field) => field !== 'weightGrams');
export function renderVitalFields() {
	const rows = observations.map((field) => {
		const { min, max, factor } = vitalScales[field];
		const range = defaultVitalLimits[field];
		return `  ${field}(${min}, ${max}, ${factor}, ${range?.min ?? null}, ${range?.max ?? null})`;
	});
	return `// Generated from @clinks/domain/care-record.
enum VitalField {
${rows.join(',\n')};

  final int min, max, factor;
  final int? warningMin, warningMax;
  const VitalField(this.min, this.max, this.factor, this.warningMin, this.warningMax);
}
`;
}

export function renderVitalCases() {
	const cases = observations.flatMap((field) => {
		const { min, max } = vitalScales[field];
		const range = defaultVitalLimits[field];
		const values = [min, max, ...Object.values(range ?? {})];
		return values.flatMap((value) =>
			[{}, { min: value }, { max: value - 1 }, { max: value }].map((custom, i) => {
				const warning = vitalWarnings({ [field]: value }, i === 0 ? {} : { [field]: custom }).length > 0;
				const limit = i === 0 ? 'null' : `(min: ${custom.min ?? null}, max: ${custom.max ?? null})`;
				return `  (field: VitalField.${field}, value: ${value}, limit: ${limit}, warning: ${warning}),`;
			}),
		);
	});
	return `// Generated from @clinks/domain/care-record.
import 'package:clinks_mobile/domain/care/vitals.dart';

const warningCases = <({VitalField field, int value, VitalRange? limit, bool warning})>[
${cases.join('\n')}
];
`;
}
