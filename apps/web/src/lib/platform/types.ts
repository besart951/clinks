/**
 * Everything the app needs from its host. The web build implements it with browser APIs (web.svelte.ts);
 * a Tauri build implements the same interfaces with native plugins, a Flutter port mirrors them. Screens and
 * models never touch localStorage, window or files directly.
 */
export interface Platform {
	preferences: Preferences;
	clearAccountPreferences(): void;
	secure: SecureStorage;
	files: FileStore;
	qr: QrImages;
	notifier: Notifier;
	location: LocationProvider;
	updater: Updater;
	inbox: SharedInbox;
	offline: OfflineFiles;
}

export type GeoPoint = { lat: number; lng: number; accuracyM: number | null };

/** One-shot device location lookup; never tracks continuously and returns null when unavailable or denied. */
export interface LocationProvider {
	current(): Promise<GeoPoint | null>;
}

export interface QrImages {
	preview(value: string, margin: number): Promise<string>;
	png(value: string, width: number): Promise<string>;
	file(value: string, format: 'svg' | 'png'): Promise<Blob>;
}

/** Files another app shared into CLinks («Teilen → CLinks»), waiting to be saved; taken once. */
export interface SharedInbox {
	take(fallbackFilename: string): Promise<File[]>;
	clear(): Promise<void>;
}

/** Copies of files kept on the device, so they open without a connection. Keys name a file's version. */
export interface OfflineFiles {
	get(key: string): Promise<Blob | null>;
	put(key: string, content: Blob): Promise<void>;
	keys(): Promise<string[]>;
	remove(key: string): Promise<void>;
	clear(): Promise<void>;
}

/** Small, non-secret settings such as theme, language and open sections. Synchronous for the first render. */
export interface Preferences {
	read<T>(key: string, fallback: T): T;
	write(key: string, value: unknown): void;
	remove(key: string): void;
}

/**
 * Session and credential data. The web stores it in localStorage; Tauri in the operating system's keychain,
 * loaded into memory before the app mounts so reads stay synchronous.
 */
export interface SecureStorage {
	read(key: string): string | null;
	write(key: string, value: string): void;
	remove(key: string): void;
}

export interface FileStore {
	readAsDataUrl(file: File): Promise<string>;
	/** Hands a generated file to the user: a download on the web, a save dialog on desktop. */
	save(content: Blob, filename: string): void;
	/** Opens a document or link outside the app. */
	open(url: string, target?: 'current-tab' | 'new-tab'): void;
	print(): void;
	/** Puts text on the clipboard, e.g. a DNS record to paste elsewhere. */
	copyText(text: string): Promise<void>;
}

export interface Notifier {
	/** Shows a system notification when the user allowed it; returns whether one was shown. */
	notify(title: string, body: string): boolean;
	/** Whether system notifications may be shown on this device. */
	permission(): 'granted' | 'denied' | 'default' | 'unsupported';
	/** Asks the person (only on their action, e.g. turning a switch on); returns whether it is allowed now. */
	request(): Promise<boolean>;
}

export type ReadyUpdate = () => Promise<void>;

export interface Updater {
	/** The build that is running, as the error log names it. */
	readonly version: string;
	/** A newer version of the app has been deployed. */
	readonly available: boolean;
	/** Download first. The returned action reloads only on explicit confirmation. */
	prepare(): Promise<ReadyUpdate>;
}
