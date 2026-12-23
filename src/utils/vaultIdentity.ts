import type { App } from 'obsidian';

/**
 * Identifier of the vault the plugin is running in. Obsidian gives every vault a unique
 * `appId` that is not stored inside the vault, so copying a plugin folder to another vault
 * does not copy it. The vault name is the fallback for builds that do not expose it.
 */
export function getVaultFingerprint(app: App): string {
	const appId = (app as unknown as { appId?: unknown }).appId;
	if (typeof appId === 'string' && appId.length > 0) {
		return `app:${appId}`;
	}
	return `name:${app.vault.getName()}`;
}
