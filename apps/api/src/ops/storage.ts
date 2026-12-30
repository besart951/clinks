import { GetObjectLockConfigurationCommand } from '@aws-sdk/client-s3';
import { hasDefaultRetention } from '../object-lock.ts';
import { ObjectStore } from '../adapters/documents/s3.ts';
import { attempt } from './probes.ts';
import type { Check } from './result.ts';
import type { Settings } from './env.ts';
const problemText: Record<string, string> = {
	unreachable: 'Bucket nicht erreichbar',
	credentials: 'Zugangsdaten werden abgelehnt',
	bucket: 'Bucket existiert nicht',
	versioning: 'Versionierung ist aus',
	write: 'Schreiben, Lesen oder Löschen schlägt fehl',
	cors: 'CORS erlaubt dem Browser keine Uploads von WEB_ORIGIN',
	secret: 'Schlüssel nicht lesbar',
};

export const storageGroup = 'Dokumenten-Bucket';
export async function checkStorage(checks: Check[], api: Settings, readOnly: boolean) {
	if (api.S3_BUCKET && api.S3_ENDPOINT && api.AWS_ACCESS_KEY_ID && api.AWS_SECRET_ACCESS_KEY) {
		const store = new ObjectStore({
			bucket: api.S3_BUCKET,
			endpoint: api.S3_ENDPOINT,
			region: api.S3_REGION ?? 'us-east-1',
			credentials: { accessKeyId: api.AWS_ACCESS_KEY_ID, secretAccessKey: api.AWS_SECRET_ACCESS_KEY },
		});
		try {
			await attempt(
				checks,
				storageGroup,
				readOnly
					? 'Erreichbar, versioniert, CORS für WEB_ORIGIN'
					: 'Erreichbar, versioniert, beschreibbar, CORS für WEB_ORIGIN',
				async () => {
					const problems = await store.check(api.WEB_ORIGIN ?? '', { readOnly });
					return (
						problems.length === 0 ||
						problems.map((problem) => problemText[problem] ?? problem).join('; ') +
							' — mit `node apps/api/src/init-bucket.ts` einrichten.'
					);
				},
				'S3_ENDPOINT und Zugangsdaten prüfen.',
			);
			if (readOnly)
				checks.push({
					group: storageGroup,
					status: 'warn',
					text: 'Schreibprobe ausgelassen.',
					hint: 'Zum Prüfen von Schreiben, Lesen und Löschen den Check einmal ohne --read-only ausführen.',
				});
			await attempt(
				checks,
				storageGroup,
				'Object Lock mit Standardaufbewahrung für neue Versionen',
				async () => {
					const lock = await store.client.send(new GetObjectLockConfigurationCommand({ Bucket: store.bucket }));
					return (
						hasDefaultRetention(lock.ObjectLockConfiguration) ||
						'Object Lock und eine Standardregel mit freigegebenem Modus und positiver Dauer in Tagen oder Jahren prüfen.'
					);
				},
				'Leserechte und Unterstützung für Object Lock beim Anbieter prüfen.',
			);
		} finally {
			store.client.destroy();
		}
	}
}
