import { redirect } from '@sveltejs/kit';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import type { PageLoad } from './$types';

/** Follow old invitations through the hash router, retaining the configured application path. */
export const load: PageLoad = ({ params, url }) =>
	redirect(307, webLink(url.href, publicRoutes.contractSign(params.token)));
