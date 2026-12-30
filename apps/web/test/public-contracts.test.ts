import { afterEach, expect, it, vi } from 'vitest';
import { PublicContractError } from '../src/lib/data/contracts/public-repository.ts';
import { publicContractsRepo } from '../src/lib/composition/contracts.ts';

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

it('submits a signing capability without staff credentials or a session refresh on failure', async () => {
	vi.stubEnv('VITE_API_URL', 'https://api.example.ch');
	const open = vi.fn();
	vi.stubGlobal('caches', { open });
	const send = vi.fn(async () => new Response('{}', { status: 401 }));
	vi.stubGlobal('fetch', send);
	const repo = await publicContractsRepo(
		'test',
		(k) => k,
		() => 'de-CH',
	);
	await expect(repo.submit({ place: 'Bern', consent: true, values: {} })).rejects.toBeInstanceOf(PublicContractError);
	expect(send).toHaveBeenCalledTimes(1);
	expect(open).not.toHaveBeenCalled();
	expect(send).toHaveBeenCalledWith(
		'https://api.example.ch/public/contracts/sign/test/submit',
		expect.objectContaining({
			method: 'POST',
			credentials: 'omit',
			cache: 'no-store',
			referrerPolicy: 'no-referrer',
			headers: { 'Content-Type': 'application/json', 'Accept-Language': 'de-CH' },
		}),
	);
});
