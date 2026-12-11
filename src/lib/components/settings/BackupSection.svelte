<script lang="ts">
	import { toast } from 'svelte-sonner';
	import { Button, Modal } from '#components/ui/index.js';
	import { _ } from '#lib/i18n/index.js';
	import { calendar, categoriesStore, routinesStore, settingsStore, templatesStore } from '#stores';
	import type { BackupFile, BackupSummary, RestoreSkipped } from '#types';
	import {
		backupFilename,
		formatDateMedium,
		getLastBackupAt,
		setLastBackupAt,
		summarizeBackup
	} from '#utils';
	import { fetchBackup, restoreBackup, syncSubscriptionNow } from '#api/pocketbase.js';

	let lastBackupAt = $state<Date | null>(getLastBackupAt());
	let downloading = $state(false);
	let restoring = $state(false);

	let fileInput = $state<HTMLInputElement | null>(null);
	let pendingFile = $state<BackupFile | null>(null);
	let pendingSummary = $state<BackupSummary | null>(null);
	let confirmOpen = $state(false);

	let skipped = $state<RestoreSkipped[]>([]);
	let clearedCount = $state(0);
	let skippedOpen = $state(false);

	// Restore error codes the server sends in {ok:false, code} (400/403/500):
	// each means the restore was rejected or rolled back, so nothing changed.
	const RESTORE_ERROR_KEYS: Record<string, string> = {
		not_backup: 'settings.backup.errors.notBackup',
		version_too_new: 'settings.backup.errors.tooNew',
		schema_too_new: 'settings.backup.errors.tooNew',
		bad_collection: 'settings.backup.errors.damaged',
		missing_id: 'settings.backup.errors.damaged',
		dangling_relation: 'settings.backup.errors.damaged',
		forbidden: 'settings.backup.errors.forbidden',
		restore_failed: 'settings.backup.restoreFailed'
	};

	async function handleDownload() {
		downloading = true;
		try {
			const file = await fetchBackup();
			const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = backupFilename(new Date());
			document.body.appendChild(a);
			a.click();
			a.remove();
			// Revoke on the next tick so the browser has started the download.
			setTimeout(() => URL.revokeObjectURL(url), 0);

			const now = new Date();
			setLastBackupAt(now);
			lastBackupAt = now;
			toast.success($_('settings.backup.downloaded'));
		} catch (error) {
			console.error('Backup download failed:', error);
			toast.error($_('settings.backup.downloadFailed'));
		} finally {
			downloading = false;
		}
	}

	async function handleFilePicked(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const picked = input.files?.[0];
		// Reset so picking the same file again still fires `change`.
		input.value = '';
		if (!picked) return;

		let parsed: unknown;
		try {
			parsed = JSON.parse(await picked.text());
		} catch {
			toast.error($_('settings.backup.notABackup'));
			return;
		}

		const summary = summarizeBackup(parsed);
		if (!summary) {
			toast.error($_('settings.backup.notABackup'));
			return;
		}

		pendingFile = parsed as BackupFile;
		pendingSummary = summary;
		confirmOpen = true;
	}

	function closeConfirm() {
		if (restoring) return;
		confirmOpen = false;
		pendingFile = null;
		pendingSummary = null;
	}

	// Which message a failed restore gets. A ClientResponseError carries the
	// HTTP status (0 = network error/abort) and the parsed body in .response.
	// - 'definite': the server answered with a known outcome (a {code} body, or
	//   401 before anything was read) — nothing was changed.
	// - 'uncertain': no answer we can trust (network drop, proxy timeout, 413,
	//   5xx without a code, restore_uncertain) — the server may have committed.
	function classifyRestoreError(error: unknown): { kind: 'definite'; key: string } | { kind: 'uncertain' } {
		const err = error as { status?: unknown; response?: { code?: unknown } } | null;
		const code = err?.response?.code;
		if (typeof code === 'string' && code !== 'restore_uncertain') {
			return { kind: 'definite', key: RESTORE_ERROR_KEYS[code] ?? 'settings.backup.restoreFailed' };
		}
		if (err?.status === 401) return { kind: 'definite', key: 'settings.backup.restoreFailed' };
		return { kind: 'uncertain' };
	}

	// Reload everything the UI shows from the server after a restore (or a
	// restore whose outcome is unknown).
	async function reloadAfterRestore(file: BackupFile) {
		await Promise.allSettled([
			settingsStore.load(),
			categoriesStore.load(),
			templatesStore.load(),
			routinesStore.load(),
			calendar.loadEvents()
		]);

		// Restore wiped external_events; refetch active feeds in the background
		// and reload events once they're in. Failures surface on the
		// subscriptions page, so ignore them here.
		const syncs: Promise<void>[] = [];
		for (const sub of file.collections.calendar_subscriptions ?? []) {
			if (sub.is_active && typeof sub.id === 'string') {
				syncs.push(syncSubscriptionNow(sub.id));
			}
		}
		if (syncs.length > 0) {
			void Promise.allSettled(syncs).then(() => calendar.loadEvents());
		}
	}

	async function handleConfirmRestore() {
		if (!pendingFile) return;
		const file = pendingFile;
		restoring = true;
		let toReview: RestoreSkipped[] = [];
		let toReviewCleared = 0;
		try {
			const result = await restoreBackup(file);
			await reloadAfterRestore(file);

			if (result.warning) {
				console.warn('Restore warning:', result.warning);
				toast.warning($_('settings.backup.restoredWithWarning'));
			} else {
				toast.success($_('settings.backup.restored'));
			}
			toReview = result.skipped;
			toReviewCleared = result.cleared;
		} catch (error) {
			console.error('Restore failed:', error);
			const outcome = classifyRestoreError(error);
			if (outcome.kind === 'definite') {
				toast.error($_(outcome.key));
			} else {
				toast.error($_('settings.backup.restoreUncertain'));
				await reloadAfterRestore(file);
			}
		} finally {
			restoring = false;
			closeConfirm();
		}
		// Open after the confirm dialog has closed, so the two never stack.
		if (toReview.length > 0 || toReviewCleared > 0) {
			skipped = toReview;
			clearedCount = toReviewCleared;
			skippedOpen = true;
		}
	}
</script>

<section class="bg-white dark:bg-neutral-800 rounded-xl shadow-sm border border-neutral-100 dark:border-neutral-700 p-6">
	<h2 class="text-lg font-semibold text-neutral-800 dark:text-neutral-100 mb-4">{$_('settings.backup.title')}</h2>

	<p class="text-sm text-neutral-600 dark:text-neutral-400">{$_('settings.backup.description')}</p>
	<p class="text-xs text-neutral-400 dark:text-neutral-500 mt-1">
		{$_('settings.backup.lastBackup', {
			values: { date: lastBackupAt ? formatDateMedium(lastBackupAt) : $_('settings.backup.never') }
		})}
	</p>

	<div class="flex flex-wrap gap-3 mt-4">
		<Button variant="secondary" loading={downloading} disabled={downloading || restoring} onclick={handleDownload}>
			{$_('settings.backup.download')}
		</Button>
		<Button variant="secondary" disabled={downloading || restoring} onclick={() => fileInput?.click()}>
			{$_('settings.backup.restore')}
		</Button>
		<input
			bind:this={fileInput}
			type="file"
			accept=".json,application/json"
			class="hidden"
			onchange={handleFilePicked}
		/>
	</div>
</section>

<Modal bind:open={confirmOpen} title={$_('settings.backup.confirmTitle')} size="sm" onclose={closeConfirm}>
	{#if pendingSummary}
		<div class="space-y-3 text-sm">
			<p class="text-neutral-700 dark:text-neutral-200">
				{$_('settings.backup.confirmSummary', {
					values: {
						date: formatDateMedium(pendingSummary.exportedAt),
						events: pendingSummary.events,
						routines: pendingSummary.routines,
						categories: pendingSummary.categories,
						templates: pendingSummary.templates
					}
				})}
			</p>
			<p class="font-medium text-red-600 dark:text-red-400">{$_('settings.backup.confirmWarning')}</p>
			<p class="text-neutral-500 dark:text-neutral-400">{$_('settings.backup.confirmTip')}</p>
		</div>
	{/if}

	{#snippet footer()}
		<Button variant="secondary" disabled={restoring} onclick={closeConfirm}>
			{$_('settings.backup.cancel')}
		</Button>
		<Button variant="danger" loading={restoring} disabled={restoring} onclick={handleConfirmRestore}>
			{$_('settings.backup.confirmButton')}
		</Button>
	{/snippet}
</Modal>

<Modal bind:open={skippedOpen} title={$_('settings.backup.skippedTitle')} size="md">
	<div class="space-y-3 text-sm">
		<ul class="space-y-2">
			{#each skipped as item, i (i)}
				<li class="rounded-lg bg-neutral-50 dark:bg-neutral-900 px-3 py-2 wrap-anywhere">
					<p class="font-medium text-neutral-800 dark:text-neutral-100">{item.label}</p>
					<p class="text-xs text-neutral-500 dark:text-neutral-400">{item.reason}</p>
				</li>
			{/each}
		</ul>
		{#if clearedCount > 0}
			<p class="text-neutral-600 dark:text-neutral-400">
				{$_('settings.backup.clearedNote', { values: { count: clearedCount } })}
			</p>
		{/if}
		<p class="text-neutral-600 dark:text-neutral-400">{$_('settings.backup.skippedIntro')}</p>
	</div>
</Modal>
