/** Clearing a field may give it an empty value, but user edits always produce a concrete value. */
export interface EditableValue<T, Empty = undefined> {
	value: T | Empty;
	onchange: (value: T) => void;
	disabled?: boolean;
}
