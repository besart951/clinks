/**
 * The end of a `switch` over a fixed set: `default: return unreachable(value)`. A value added to the set and not
 * handled leaves `value` typed as that value instead of `never`, so the call fails to compile.
 */
export function unreachable(value: never): never {
	throw new Error(`Unhandled value: ${String(value)}`);
}
