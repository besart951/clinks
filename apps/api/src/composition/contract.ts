import { nodeContractPdf } from '../adapters/contracts/pdf.ts';
import { importDocxToTiptap } from '@clinks/contract-pdf';
import type { Services } from '../services/context.ts';
import { bookingTemplateUsage } from '../services/booking/default-contract.ts';
import { templateLibrary } from '../services/contracts/template-library.ts';
import { workspaceContracts } from '../services/contracts/workspace-contracts.ts';
import { signatures } from '../services/contracts/signatures.ts';
import { publicContracts } from '../services/contracts/public.ts';

export function contractServices(services: Services) {
	const signing = {
		db: services.db,
		limiter: services.limiter,
		now: services.now,
		stores: services.stores,
		config: services.config,
		secrets: services.secrets,
		pdf: nodeContractPdf,
	};
	return {
		templates: templateLibrary(
			services,
			{ decode: importDocxToTiptap, clean: nodeContractPdf.clean },
			bookingTemplateUsage,
		),
		contracts: workspaceContracts(signing),
		signatures: signatures(services),
		publicContracts: publicContracts(signing),
	};
}
