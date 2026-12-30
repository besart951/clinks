import { decodeMail } from '../adapters/mail/mime.ts';
import type { Services } from '../services/context.ts';
import { InboundMail } from '../services/delivery/inbound.ts';
import { inboundHandler } from '../services/delivery/routing.ts';
import type { InboundSource } from '../services/ports/inbound.ts';

export function incomingMail(services: Pick<Services, 'db' | 'stores' | 'now'>, source: InboundSource, domain: string) {
	const handle = inboundHandler(services, domain);
	return new InboundMail(
		source,
		async (id, raw) => handle(await decodeMail(id, raw, domain.toLowerCase())),
		services.now,
	);
}
