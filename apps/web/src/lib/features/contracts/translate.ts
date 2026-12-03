import { useWorkspace } from '#lib/workspace.svelte';
import type { TranslationParams } from '#lib/i18n/translator.svelte';
export type ContractText = (key: string, params?: TranslationParams) => string;
/** Shared signer components can also be mounted outside a signed-in workspace. */
export function contractText(provided: () => ContractText | undefined): ContractText {
	if (provided()) return (key, params) => provided()!(key, params);
	const workspace = useWorkspace();
	return workspace.t.bind(workspace);
}
