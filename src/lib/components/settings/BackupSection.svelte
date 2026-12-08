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
	let skippedOpen = $state(false);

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
			toast.error(serverMessage(error) ?? (error instanceof Error ? error.message : String(error)));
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

	// The restore route returns {ok:false, code, message} for 400/403/500, but a
	// 401 body is {error} — callers fall back to a generic text when this is null.
	function serverMessage(error: unknown): string | null {
		const response = (error as { response?: { message?: unknown } } | null)?.response;
		return typeof response?.message === 'string' && response.message ? response.message : null;
	}

	async function handleConfirmRestore() {
		if (!pendingFile) return;
		const file = pendingFile;
		restoring = true;
		let toReview: RestoreSkipped[] = [];
		try {
			const result = await restoreBackup(file);

			await Promise.allSettled([
				settingsStore.load(),
				categoriesStore.load(),
				templatesStore.load(),
				routinesStore.load(),
				calendar.loadEvents()
			]);

			// Restore wiped external_events; refetch active feeds in the background.
			// Failures surface on the subscriptions page, so ignore them here.
			for (const sub of file.collections.calendar_subscriptions ?? []) {
				if (sub.is_active && typeof sub.id === 'string') {
					syncSubscriptionNow(sub.id).catch(() => {});
				}
			}

			toast.success($_('settings.backup.restored'));
			toReview = result.skipped;
		} catch (error) {
			toast.error(serverMessage(error) ?? $_('settings.backup.restoreFailed'));
		} finally {
			restoring = false;
			closeConfirm();
		}
		// Open after the confirm dialog has closed, so the two never stack.
		if (toReview.length > 0) {
			skipped = toReview;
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
		<p class="text-neutral-600 dark:text-neutral-400">{$_('settings.backup.skippedIntro')}</p>
	</div>
</Modal>
