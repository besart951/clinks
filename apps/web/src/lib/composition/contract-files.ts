import { browserFileCache } from '../platform/file-cache.ts';

/** Shared only by the synthetic workspace, booking links and demo signers. */
export function demoContractFiles() {
	return browserFileCache('clinks-synthetic-contract-files');
}
