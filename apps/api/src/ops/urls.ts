export const isHttps = (value: string | undefined): value is string => {
	try {
		return new URL(value ?? '').protocol === 'https:';
	} catch {
		return false;
	}
};

/** Nodemailer derives implicit TLS from the protocol. A query parameter cannot override smtp:. */
export function smtpTls(address: string | undefined): boolean {
	const url = URL.parse(address ?? '');
	if (!url?.hostname || (url.protocol !== 'smtps:' && url.protocol !== 'smtp:')) return false;
	const params = url.searchParams;
	const implicit = url.protocol === 'smtps:';
	const matches = (name: string, expected: boolean) => {
		const values = params.getAll(name);
		return values.length === 0 || (values.length === 1 && values[0] === String(expected));
	};
	return (
		matches('secure', implicit) &&
		matches('ignoreTLS', false) &&
		matches('opportunisticTLS', false) &&
		matches('tls.rejectUnauthorized', true) &&
		(implicit || (params.has('requireTLS') && matches('requireTLS', true)))
	);
}
