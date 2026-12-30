import { unreachable } from '../shared/unreachable.ts';
import { type ContractFieldDefinition, type ContractFieldValue, type ContractFieldValues } from './model.ts';

const cleanText = (value: unknown, max: number) =>
	typeof value === 'string' && value.trim().length > 0 && value.length <= max;
function validSignature(value: ContractFieldValue): boolean {
	if (typeof value !== 'object' || !value) return false;
	if (value.kind === 'typed') return cleanText(value.name, 120);
	if (value.kind !== 'drawn' || !Array.isArray(value.strokes) || value.strokes.length > 96) return false;
	let total = 0,
		ink = false;
	for (const line of value.strokes) {
		if (!Array.isArray(line) || !line.length || (total += line.length) > 4000) return false;
		for (const point of line) {
			if (!point || ![point.x, point.y].every((x) => Number.isFinite(x) && x >= 0 && x <= 1)) return false;
			if (Math.abs(point.x - line[0].x) + Math.abs(point.y - line[0].y) > 0.003) ink = true;
		}
	}
	return ink;
}
function validField(field: ContractFieldDefinition, value: ContractFieldValue): boolean {
	switch (field.type) {
		case 'signature':
			return validSignature(value);
		case 'initials':
			return cleanText(value, 12) || validSignature(value);
		case 'checkbox':
			return typeof value === 'boolean' && (!field.required || value);
		case 'date':
			return (
				typeof value === 'string' &&
				/^\d{4}-\d{2}-\d{2}$/u.test(value) &&
				new Date(value + 'T00:00:00Z').toJSON()?.slice(0, 10) === value
			);
		case 'place':
			return cleanText(value, 120);
		case 'text':
			return cleanText(value, 2000);
		default:
			return unreachable(field.type);
	}
}
/** Reports missing, invalid and foreign fields. No other role's data may be written. */
export function validateSignerSubmission(
	fields: readonly ContractFieldDefinition[],
	roleKey: string,
	submission: ContractFieldValues,
): string[] {
	const assigned = fields.filter((f) => f.roleKey === roleKey);
	const invalid = Object.keys(submission).filter((id) => !assigned.some((f) => f.id === id));
	for (const field of assigned) {
		if (Object.hasOwn(submission, field.id) ? !validField(field, submission[field.id]) : field.required)
			invalid.push(field.id);
	}
	return invalid;
}
