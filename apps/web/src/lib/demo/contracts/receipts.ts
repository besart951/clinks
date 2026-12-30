import { canonicalContractPayload } from '@clinks/domain/contracts';

export type Receipt = {
	tenantId: string;
	userId: string;
	requestId: string;
	operation: string;
	payload: string;
	id: string;
};

export type Operation = 'template' | 'issue' | `version:${string}`;

type Actor = { tenantId: string; userId: string };

// Older demo stores used ordinary JSON and kept the template ID in the operation.
// The ID is part of the payload identity, not a fresh request namespace.
export function matchesReceipt(payload: string, canonical: string) {
	if (payload === canonical) return true;
	try {
		return canonicalContractPayload(JSON.parse(payload)) === canonical;
	} catch {
		return false;
	}
}

export function reserveRequest(
	receipts: Receipt[],
	actor: Actor,
	operation: Operation,
	requestId: string,
	input: unknown,
	create: () => string,
) {
	const compatible = (other: string) =>
		operation === other || (operation.startsWith('version:') && other.startsWith('version:'));
	const prior = receipts.find(
		(r) =>
			r.tenantId === actor.tenantId &&
			r.userId === actor.userId &&
			r.requestId === requestId &&
			compatible(r.operation),
	);
	const payload = canonicalContractPayload(input);
	if (prior) return prior.operation === operation && matchesReceipt(prior.payload, payload) ? prior.id : null;
	const id = create();
	receipts.push({ tenantId: actor.tenantId, userId: actor.userId, operation, requestId, payload, id });
	return id;
}
