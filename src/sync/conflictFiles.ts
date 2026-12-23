import { normalizePath } from 'obsidian';

/**
 * Encrypted notes (for example meld-encrypt `.mdenc`) are opaque ciphertext.
 * Merging, inserting conflict markers or diffing them corrupts the payload,
 * so conflicts on these files must always keep both complete versions.
 */
const ENCRYPTED_NOTE_EXTENSIONS = ['.mdenc'];

export function isEncryptedNotePath(path: string): boolean {
	const lower = normalizePath(path).toLowerCase();
	return ENCRYPTED_NOTE_EXTENSIONS.some(extension => lower.endsWith(extension));
}

function pad(value: number): string {
	return String(value).padStart(2, '0');
}

/** `2026-08-20 13-27-06` in local time; no colons so it is a valid Windows file name. */
export function formatVersionStamp(timestamp: number): string {
	const date = new Date(Number.isFinite(timestamp) && timestamp > 0 ? timestamp : Date.now());
	return (
		`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
		`${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`
	);
}

/**
 * Path of the extra copy created by "keep both", for example
 * `0.Info/mail (remote 2026-08-18 14-46-01).mdenc`.
 *
 * Deliberately does not use the `.sync-conflict-…` / `.remote` suffixes: those are
 * treated as generated artifacts, excluded from sync and removed by the duplicate cleanup.
 */
export function versionedCopyPath(path: string, modifiedAt: number, label: string, attempt = 0): string {
	const normalizedPath = normalizePath(path);
	const slashIndex = normalizedPath.lastIndexOf('/');
	const dir = slashIndex >= 0 ? normalizedPath.slice(0, slashIndex + 1) : '';
	const fileName = slashIndex >= 0 ? normalizedPath.slice(slashIndex + 1) : normalizedPath;
	const dotIndex = fileName.lastIndexOf('.');
	const stem = dotIndex > 0 ? fileName.slice(0, dotIndex) : fileName;
	const ext = dotIndex > 0 ? fileName.slice(dotIndex) : '';
	const suffix = attempt > 0 ? ` ${attempt + 1}` : '';
	return normalizePath(`${dir}${stem} (${label} ${formatVersionStamp(modifiedAt)}${suffix})${ext}`);
}
