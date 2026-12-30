export const mailpit = process.env.MAILPIT_URL ?? 'http://localhost:8025';

/** The six-digit code from the newest mail to `email` in Mailpit. */
export async function codeFor(email: string): Promise<string> {
	for (let attempt = 0; attempt < 20; attempt++) {
		const response = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
		const { messages } = (await response.json()) as { messages: { Snippet: string }[] };
		const code = messages[0] && /\b(\d{6})\b/.exec(messages[0].Snippet)?.[1];
		if (code) return code;
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
	throw new Error(`no code mailed to ${email}`);
}

export const apiUrl = process.env.VITE_API_URL ?? 'http://localhost:8787';

/** One call to the API, as a script would make it: the token goes in, JSON comes back. */
export async function api<T>(
	method: string,
	path: string,
	options: { token?: string; body?: unknown } = {},
): Promise<T> {
	const response = await fetch(`${apiUrl}${path}`, {
		method,
		headers: {
			'X-Clinks-Client': 'web',
			...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
			...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
		},
		body: options.body === undefined ? undefined : JSON.stringify(options.body),
	});
	const text = await response.text();
	if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
	return (text ? JSON.parse(text) : null) as T;
}

/** The newest mail to `email` whose subject matches, with its full text. */
export async function mailFor(email: string, subject: RegExp): Promise<string> {
	for (let attempt = 0; attempt < 40; attempt++) {
		const response = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
		const { messages } = (await response.json()) as { messages: { ID: string; Subject: string }[] };
		const match = messages.find((message) => subject.test(message.Subject));
		if (match) {
			const message = (await (await fetch(`${mailpit}/api/v1/message/${match.ID}`)).json()) as { Text: string };
			return message.Text;
		}
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
	throw new Error(`no mail «${subject}» to ${email}`);
}
