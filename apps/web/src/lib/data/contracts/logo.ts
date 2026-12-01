/** Only an embedded tenant image can be frozen into an issued agreement. */
export function contractLogo(data: string | null | undefined) {
	if (!data || data.length > 2_800_000) return;
	const match = /^data:image\/(png|jpeg);base64,([a-zA-Z0-9+/]+=*)$/u.exec(data);
	if (!match) return;
	try {
		return { bytes: Uint8Array.from(atob(match[2]), (c) => c.charCodeAt(0)), format: match[1] as 'png' | 'jpeg' };
	} catch {
		return;
	}
}
