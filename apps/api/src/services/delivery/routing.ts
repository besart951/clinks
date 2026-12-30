import type { Services } from '../context.ts';
import type { InboundLetter } from '../ports/inbound.ts';
import { readBounceAddress } from '../mail/addresses.ts';
import { bounce } from './bounce.ts';
import { fileLetter } from './filing.ts';

export function inboundHandler(services: Pick<Services, 'db' | 'now' | 'stores'>, domain: string) {
	const suffix = '@' + domain.toLowerCase();
	return async function handle(letter: InboundLetter) {
		// Check envelope headers before visible recipients, including for BCC deliveries.
		const addresses = [...letter.envelope, ...letter.recipients].map((address) => address.toLowerCase().trim());
		for (const address of new Set(addresses)) {
			if (!address.endsWith(suffix)) continue;
			const local = address.slice(0, -suffix.length);
			const failure = readBounceAddress(local);
			if (failure) return bounce(services, failure.outboxId, failure.tenantId, letter.text);
			const filing = await services.db
				.selectFrom('auth.mailInboundAddresses')
				.select(['tenantId', 'createdBy'])
				.where('localPart', '=', local)
				.where('active', '=', true)
				.executeTakeFirst();
			if (filing)
				return fileLetter(
					services,
					{ tenantId: filing.tenantId, userId: filing.createdBy },
					{
						...letter,
						recipients: letter.recipients.filter((recipient) => !recipient.endsWith(suffix)),
					},
				);
		}
	};
}
