import { demoContractFiles } from './contract-files.ts';
import { browserStorage } from '../platform/web-storage.ts';
import { remotePublicContracts } from '../data/contracts/public.ts';
import type { PublicContractsRepo } from '../data/contracts/public-repository.ts';

export async function publicContractsRepo(
	token: string,
	t: (key: string) => string,
	locale: () => string,
): Promise<PublicContractsRepo> {
	const origin = import.meta.env.VITE_API_URL;
	if (!origin)
		return (await import('../demo/contracts/public.ts')).publicDemo(
			{ storage: browserStorage(), files: demoContractFiles() },
			token,
			t,
		);

	return remotePublicContracts(origin, token, t, locale);
}
