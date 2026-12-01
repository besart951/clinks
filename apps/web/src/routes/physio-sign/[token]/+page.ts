import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';
/** Existing invitations stay usable after the contract migration. */
export const load: PageLoad = ({ params }) => redirect(307, '/contract-sign/' + encodeURIComponent(params.token));
