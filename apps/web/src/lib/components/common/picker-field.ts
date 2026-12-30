/** Presentation shared by the select and searchable versions of the same field. */
export interface PickerField {
	id?: string;
	label?: string;
	placeholder?: string;
	invalid?: boolean;
	size?: 'sm' | 'default';
	class?: string;
}
