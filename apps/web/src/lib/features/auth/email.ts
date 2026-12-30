// One navigation within the same tab. Never put the address in a URL or persistent storage.
const pendingEmail = new WeakMap<object, string>();
export function passAuthEmail(workspace: object, address: string) {
	pendingEmail.set(workspace, address.trim());
}
export function takeAuthEmail(workspace: object) {
	const address = pendingEmail.get(workspace) ?? '';
	pendingEmail.delete(workspace);
	return address;
}
