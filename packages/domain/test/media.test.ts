import { expect, it } from 'vitest';
import { mediaProfiles, mediaActions, mediaScopes, mediaPermission, isMediaScope } from '../src/media/media.ts';
import { productOf } from '../src/tenancy/products.ts';
import { permissions } from '../src/access/modules.ts';

it('registers independent media rights under each booked product', () => {
	for (const scope of mediaScopes) {
		expect(isMediaScope(scope)).toBe(true);
		for (const action of mediaActions) {
			const right = mediaPermission(scope, action);
			expect(permissions).toContain(right);
			expect(productOf(right)).toBe(mediaProfiles[scope].module);
		}
	}
	expect(isMediaScope('general')).toBe(false);
	expect(mediaProfiles.physio.recipient).not.toBe(mediaProfiles.spitex.recipient);
});
