<script lang="ts">
  import { onMount } from 'svelte';
  import { Pause, Play, RefreshCw, ShieldAlert, XCircle } from 'lucide-svelte';
  import { PERMISSIONS, type NotificationMessage, type SystemHealth, type WaDevice } from '@wa-gateway/shared';
  import { apiFetch, apiFetchList } from '$lib/api/eden.ts';
  import { toast } from '$lib/stores/toast.store.svelte.ts';
  import { hasPermission } from '$lib/utils/rbac.ts';
  import StatusBadge from '$lib/components/StatusBadge.svelte';

  let { data } = $props();

  let devices = $state<WaDevice[]>([]);
  let queuedMessages = $state<NotificationMessage[]>([]);
  let workerPaused = $state(false);
  let pausedBy = $state<string | null>(null);
  let pausedAt = $state<string | null>(null);
  let loading = $state(true);

  let canManageQueue = $derived(hasPermission(data.user, PERMISSIONS.NOTIFIKASI_MANAGE));

  async function loadQueueData() {
    loading = true;
    try {
      const [devRes, msgRes, healthRes] = await Promise.all([
        apiFetch<WaDevice[]>('/api/v1/devices'),
        apiFetchList<NotificationMessage>('/api/v1/messages?status=queued&limit=50'),
        apiFetch<SystemHealth>('/api/v1/system/health').catch(() => null)
      ]);
      devices = devRes.data;
      queuedMessages = msgRes.data;
      if (healthRes?.data?.worker) {
        workerPaused = healthRes.data.worker.paused;
        pausedBy = healthRes.data.worker.pausedBy;
        pausedAt = healthRes.data.worker.pausedAt;
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat antrean');
    } finally {
      loading = false;
    }
  }

  async function toggleWorker() {
    const nextPaused = !workerPaused;
    if (
      nextPaused &&
      typeof window !== 'undefined' &&
      !window.confirm('Jeda worker antrean? Pengiriman pesan baru akan ditahan sampai dilanjutkan kembali.')
    ) {
      return;
    }
    try {
      const res = await apiFetch<{ running: boolean; paused: boolean; pausedBy?: string | null; pausedAt?: string | null }>(
        '/api/v1/system/worker/toggle',
        {
          method: 'POST',
          body: JSON.stringify({ paused: nextPaused })
        }
      );
      workerPaused = res.data.paused;
      pausedBy = res.data.pausedBy ?? null;
      pausedAt = res.data.pausedAt ?? null;
      toast.success(workerPaused ? 'Worker antrean dijeda sementara' : 'Worker antrean dilanjutkan');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengubah status worker');
    }
  }

  async function cancelQueued(id: string) {
    try {
      await apiFetch(`/api/v1/messages/${id}/cancel`, { method: 'POST' });
      toast.success('Pesan antrean berhasil dibatalkan');
      await loadQueueData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal membatalkan pesan');
    }
  }

  onMount(() => void loadQueueData());
</script>

<svelte:head>
  <title>Kontrol Antrean &amp; Anti-Ban — SIGAP</title>
</svelte:head>

<section class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
  <div>
    <span class="text-xs font-semibold text-light-secondary dark:text-dark-secondary uppercase tracking-widest">
      THROTTLING &amp; DATABASE QUEUE
    </span>
    <h1 class="font-headline text-2xl sm:text-3xl font-bold text-light-primary dark:text-dark-primary">
      Kontrol Antrean &amp; Anti-Ban
    </h1>
  </div>
  <div class="flex items-center gap-2">
    <button
      type="button"
      onclick={() => loadQueueData()}
      class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-light-outline-variant/70 text-xs font-semibold bg-light-surface/80 dark:bg-dark-surface-container"
    >
      <RefreshCw class="w-3.5 h-3.5" />
      <span>Muat Ulang</span>
    </button>
    {#if canManageQueue}
      <button
        type="button"
        onclick={toggleWorker}
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold shadow-sm {workerPaused
          ? 'bg-emerald-status text-white'
          : 'bg-amber-status text-white'}"
      >
        {#if workerPaused}
          <Play class="w-3.5 h-3.5" />
          <span>Lanjutkan Worker</span>
        {:else}
          <Pause class="w-3.5 h-3.5" />
          <span>Jeda Worker</span>
        {/if}
      </button>
    {/if}
  </div>
</section>

{#if workerPaused}
  <div class="p-4 rounded-xl bg-amber-container/75 border border-amber-status/40 text-on-amber-container text-sm flex items-center justify-between gap-3">
    <div>
      <strong>Worker antrean sedang dijeda</strong>
      {#if pausedBy || pausedAt}
        <span class="text-xs block opacity-90">
          {pausedBy ? `Oleh ${pausedBy}` : ''}{pausedAt ? ` • sejak ${new Date(pausedAt).toLocaleString('id-ID')}` : ''}
        </span>
      {/if}
    </div>
  </div>
{/if}

<!-- Aturan Batas Pengiriman per Perangkat -->
<section class="bg-light-surface/80 dark:bg-dark-surface/80 backdrop-blur-md border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
  <div class="flex items-center gap-2.5">
    <ShieldAlert class="w-5 h-5 text-gold-accent" />
    <div>
      <h2 class="font-title text-base font-bold text-light-primary dark:text-dark-primary">
        Aturan Batas Pengiriman (Anti-Ban Throttling &amp; Jitter)
      </h2>
      <p class="text-xs text-light-on-surface-variant">
        Setiap perangkat memproses antrean secara sekuensial dengan jeda acak dan auto-retry eksponensial (+30dtk, +2mnt, +5mnt).
      </p>
    </div>
  </div>
  <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
    {#each devices as dev (dev.id)}
      <div class="p-4 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 border border-light-outline-variant/50 flex flex-col gap-2">
        <div class="flex items-center justify-between">
          <span class="font-semibold text-sm">{dev.nama}</span>
          <StatusBadge status={dev.status} />
        </div>
        <div class="text-xs text-light-on-surface-variant flex justify-between">
          <span>Jeda acak: <strong class="font-mono">{dev.delayMinMs}-{dev.delayMaxMs}ms</strong></span>
          <span>Batas: <strong class="font-mono">{dev.maxPerMinute}/mnt</strong></span>
        </div>
      </div>
    {/each}
  </div>
</section>

{#if workerPaused}
  <div class="p-4 rounded-xl bg-amber-container/75 border border-amber-status/40 text-on-amber-container text-sm flex items-center justify-between gap-3">
    <div>
      <strong>Worker antrean sedang dijeda</strong>
      {#if pausedBy || pausedAt}
        <span class="text-xs block opacity-90">
          {pausedBy ? `Oleh ${pausedBy}` : ''}{pausedAt ? ` • sejak ${new Date(pausedAt).toLocaleString('id-ID')}` : ''}
        </span>
      {/if}
    </div>
  </div>
{/if}

<!-- Daftar Antrean Aktif -->
<section class="bg-light-surface/80 dark:bg-dark-surface/80 backdrop-blur-md border border-light-outline-variant/60 rounded-2xl shadow-sm overflow-hidden">
  <header class="px-6 py-4 border-b border-light-outline-variant/50 flex items-center justify-between">
    <h2 class="font-title text-base font-bold">Daftar Antrean Notifikasi ({queuedMessages.length})</h2>
    <span class="text-xs text-light-on-surface-variant">Prioritas HIGH diproses terlebih dahulu</span>
  </header>
  <div class="overflow-x-auto">
    <table class="w-full text-left border-collapse text-sm">
      <thead>
        <tr class="border-b border-light-outline-variant/60 bg-light-surface-container-low/60 text-xs uppercase text-light-on-surface-variant">
          <th class="px-6 py-3">Tujuan</th>
          <th class="px-6 py-3">Perangkat</th>
          <th class="px-6 py-3">Prioritas</th>
          <th class="px-6 py-3">Jadwal / Retry</th>
          <th class="px-6 py-3">Isi Pesan</th>
          {#if canManageQueue}
            <th class="px-6 py-3 text-right">Aksi</th>
          {/if}
        </tr>
      </thead>
      <tbody class="divide-y divide-light-outline-variant/40">
        {#if loading}
          <tr><td colspan="6" class="px-6 py-8 text-center text-light-on-surface-variant">Memuat antrean...</td></tr>
        {:else if queuedMessages.length === 0}
          <tr><td colspan="6" class="px-6 py-8 text-center text-light-on-surface-variant">Antrean kosong — semua pesan telah diproses.</td></tr>
        {:else}
          {#each queuedMessages as msg (msg.id)}
            <tr>
              <td class="px-6 py-3 font-mono text-xs">{msg.recipientPhone}</td>
              <td class="px-6 py-3 text-xs">{msg.deviceName ?? '-'}</td>
              <td class="px-6 py-3">
                <span class="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase {msg.priority === 'high' ? 'bg-gold-container text-on-gold-container' : 'bg-light-surface-container text-light-on-surface-variant'}">
                  {msg.priority}
                </span>
              </td>
              <td class="px-6 py-3 text-xs font-mono">
                {msg.scheduledAt ? new Date(msg.scheduledAt).toLocaleString('id-ID') : 'Segera'} • Retry {msg.retryCount}/{msg.maxRetries}
              </td>
              <td class="px-6 py-3 max-w-xs truncate text-xs">{msg.content}</td>
              {#if canManageQueue}
                <td class="px-6 py-3 text-right">
                  <button
                    type="button"
                    onclick={() => cancelQueued(msg.id)}
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold text-light-error hover:bg-light-error-container/60"
                  >
                    <XCircle class="w-3.5 h-3.5" />
                    <span>Batalkan</span>
                  </button>
                </td>
              {/if}
            </tr>
          {/each}
        {/if}
      </tbody>
    </table>
  </div>
</section>

{#if workerPaused}
  <div class="p-4 rounded-xl bg-amber-container/75 border border-amber-status/40 text-on-amber-container text-sm flex items-center justify-between gap-3">
    <div>
      <strong>Worker antrean sedang dijeda</strong>
      {#if pausedBy || pausedAt}
        <span class="text-xs block opacity-90">
          {pausedBy ? `Oleh ${pausedBy}` : ''}{pausedAt ? ` • sejak ${new Date(pausedAt).toLocaleString('id-ID')}` : ''}
        </span>
      {/if}
    </div>
  </div>
{/if}

