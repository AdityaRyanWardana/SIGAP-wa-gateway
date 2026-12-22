<script lang="ts">
  import { onMount } from 'svelte';
  import { Download, Eye, RotateCcw, Search, XCircle } from 'lucide-svelte';
  import {
    MESSAGE_STATUSES,
    PERMISSIONS,
    type NotificationMessage,
    type PaginationMeta
  } from '@wa-gateway/shared';
  import { apiFetch, apiFetchList } from '$lib/api/eden.ts';
  import { toast } from '$lib/stores/toast.store.svelte.ts';
  import { hasPermission } from '$lib/utils/rbac.ts';
  import StatusBadge from '$lib/components/StatusBadge.svelte';

  let { data } = $props();

  let messages = $state<NotificationMessage[]>([]);
  let meta = $state<PaginationMeta>({ page: 1, limit: 20, total: 0, totalPages: 1 });
  let loading = $state(true);

  let search = $state('');
  let statusFilter = $state('');
  let dateFrom = $state('');
  let dateTo = $state('');
  let pageNum = $state(1);

  let detailMsg = $state<NotificationMessage | null>(null);

  let canManage = $derived(hasPermission(data.user, PERMISSIONS.NOTIFIKASI_MANAGE));
  let canExport = $derived(hasPermission(data.user, PERMISSIONS.NOTIFIKASI_EXPORT));

  function buildQueryParams() {
    const p = new URLSearchParams({ page: String(pageNum), limit: '20' });
    if (search.trim()) p.set('search', search.trim());
    if (statusFilter) p.set('status', statusFilter);
    if (dateFrom) p.set('dateFrom', dateFrom);
    if (dateTo) p.set('dateTo', dateTo);
    return p.toString();
  }

  async function loadMessages() {
    loading = true;
    try {
      const res = await apiFetchList<NotificationMessage>(`/api/v1/messages?${buildQueryParams()}`);
      messages = res.data;
      meta = res.meta;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat log pesan');
    } finally {
      loading = false;
    }
  }

  async function openDetail(id: string) {
    try {
      const res = await apiFetch<NotificationMessage>(`/api/v1/messages/${id}`);
      detailMsg = res.data;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat detail pesan');
    }
  }

  async function handleRetry(id: string) {
    try {
      await apiFetch(`/api/v1/messages/${id}/retry`, { method: 'POST' });
      toast.success('Pesan berhasil dijadwalkan ulang (Retry)');
      await loadMessages();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal melakukan retry');
    }
  }

  async function handleCancel(id: string) {
    try {
      await apiFetch(`/api/v1/messages/${id}/cancel`, { method: 'POST' });
      toast.success('Pesan antrean berhasil dibatalkan');
      await loadMessages();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal membatalkan pesan');
    }
  }

  function exportReport(format: 'csv' | 'xlsx') {
    const qs = buildQueryParams();
    window.open(`/api/v1/messages/export?format=${format}&${qs}`, '_blank');
  }

  onMount(() => void loadMessages());
</script>

<svelte:head>
  <title>Log Pesan WhatsApp — SIGAP</title>
</svelte:head>

<section class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
  <div>
    <span class="text-xs font-semibold text-light-secondary dark:text-dark-secondary uppercase tracking-widest">
      MONITORING &amp; AUDIT TRAIL
    </span>
    <h1 class="font-headline text-2xl sm:text-3xl font-bold text-light-primary dark:text-dark-primary">
      Log Pesan WhatsApp
    </h1>
  </div>
  {#if canExport}
    <div class="flex items-center gap-2">
      <button
        type="button"
        onclick={() => exportReport('csv')}
        class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-light-outline-variant/70 bg-light-surface/85 dark:bg-dark-surface-container text-xs font-semibold"
      >
        <Download class="w-3.5 h-3.5" />
        <span>Ekspor CSV</span>
      </button>
      <button
        type="button"
        onclick={() => exportReport('xlsx')}
        class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold shadow-sm"
      >
        <Download class="w-3.5 h-3.5" />
        <span>Ekspor Excel (.xlsx)</span>
      </button>
    </div>
  {/if}
</section>

<!-- Filter Bar -->
<section class="bg-light-surface/80 dark:bg-dark-surface/80 backdrop-blur-md border border-light-outline-variant/60 rounded-2xl p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
  <div class="relative lg:col-span-2">
    <Search class="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
    <input
      type="text"
      bind:value={search}
      placeholder="Cari nomor tujuan, isi pesan, atau externalRefId..."
      class="w-full pl-9 pr-3 py-2 rounded-lg border border-light-outline-variant/70 bg-light-surface dark:bg-dark-surface-container text-xs"
    />
  </div>
  <select bind:value={statusFilter} class="px-3 py-2 rounded-lg border border-light-outline-variant/70 bg-light-surface dark:bg-dark-surface-container text-xs">
    <option value="">Semua Status</option>
    {#each MESSAGE_STATUSES as st}
      <option value={st}>{st}</option>
    {/each}
  </select>
  <input type="date" bind:value={dateFrom} aria-label="Tanggal Mulai" class="px-3 py-2 rounded-lg border border-light-outline-variant/70 bg-light-surface dark:bg-dark-surface-container text-xs" />
  <button
    type="button"
    onclick={() => {
      pageNum = 1;
      void loadMessages();
    }}
    class="px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-xs font-semibold"
  >
    Terapkan Filter
  </button>
</section>

<!-- Tabel Log Pesan -->
<section class="bg-light-surface/80 dark:bg-dark-surface/80 backdrop-blur-md border border-light-outline-variant/60 rounded-2xl shadow-sm overflow-hidden">
  <div class="overflow-x-auto">
    <table class="w-full text-left border-collapse text-sm">
      <thead>
        <tr class="border-b border-light-outline-variant/60 bg-light-surface-container-low/60 text-xs uppercase text-light-on-surface-variant">
          <th class="px-5 py-3">Waktu</th>
          <th class="px-5 py-3">Tujuan</th>
          <th class="px-5 py-3">Perangkat / Klien</th>
          <th class="px-5 py-3">Isi Pesan</th>
          <th class="px-5 py-3">Status</th>
          <th class="px-5 py-3 text-right">Aksi</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-light-outline-variant/40">
        {#if loading}
          <tr><td colspan="6" class="px-5 py-8 text-center text-light-on-surface-variant">Memuat log...</td></tr>
        {:else if messages.length === 0}
          <tr><td colspan="6" class="px-5 py-8 text-center text-light-on-surface-variant">Tidak ada data log notifikasi.</td></tr>
        {:else}
          {#each messages as msg (msg.id)}
            <tr class="hover:bg-light-surface-container-low/40">
              <td class="px-5 py-3 font-mono text-xs whitespace-nowrap">{new Date(msg.createdAt).toLocaleString('id-ID')}</td>
              <td class="px-5 py-3 font-mono text-xs">{msg.recipientPhone}</td>
              <td class="px-5 py-3 text-xs">
                <div class="font-semibold">{msg.deviceName ?? '-'}</div>
                <div class="text-light-on-surface-variant">{msg.apiClientName ?? 'Web Panel'}</div>
              </td>
              <td class="px-5 py-3 max-w-xs truncate text-xs">{msg.content}</td>
              <td class="px-5 py-3"><StatusBadge status={msg.status} /></td>
              <td class="px-5 py-3 text-right whitespace-nowrap">
                <button type="button" onclick={() => openDetail(msg.id)} class="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold hover:bg-light-surface-container">
                  <Eye class="w-3.5 h-3.5" /> Detail
                </button>
                {#if canManage && msg.status === 'failed'}
                  <button type="button" onclick={() => handleRetry(msg.id)} class="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold text-gold-accent hover:bg-gold-container/50">
                    <RotateCcw class="w-3.5 h-3.5" /> Retry
                  </button>
                {/if}
                {#if canManage && msg.status === 'queued'}
                  <button type="button" onclick={() => handleCancel(msg.id)} class="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold text-light-error hover:bg-light-error-container/50">
                    <XCircle class="w-3.5 h-3.5" /> Cancel
                  </button>
                {/if}
              </td>
            </tr>
          {/each}
        {/if}
      </tbody>
    </table>
  </div>

  <footer class="px-5 py-3 border-t border-light-outline-variant/50 flex items-center justify-between text-xs">
    <span>Total {meta.total} pesan (Halaman {meta.page} dari {meta.totalPages})</span>
    <div class="flex gap-2">
      <button
        type="button"
        disabled={pageNum <= 1}
        onclick={() => {
          pageNum -= 1;
          void loadMessages();
        }}
        class="px-3 py-1 rounded border disabled:opacity-40"
      >
        Sebelumnya
      </button>
      <button
        type="button"
        disabled={pageNum >= meta.totalPages}
        onclick={() => {
          pageNum += 1;
          void loadMessages();
        }}
        class="px-3 py-1 rounded border disabled:opacity-40"
      >
        Berikutnya
      </button>
    </div>
  </footer>
</section>

<!-- Modal Detail Pesan, MessageLog & WebhookDeliveryLog -->
{#if detailMsg}
  <div class="fixed inset-0 z-50 bg-light-primary/35 backdrop-blur-sm flex items-center justify-center p-4">
    <dialog open class="glass-dialog w-full max-w-2xl m-0 p-6 max-h-[85vh] overflow-y-auto">
      <header class="flex items-center justify-between pb-4 border-b border-light-outline-variant/50">
        <div>
          <h2 class="font-headline text-lg font-bold">Detail Notifikasi</h2>
          <p class="font-mono text-xs text-light-on-surface-variant">{detailMsg.id}</p>
        </div>
        <button type="button" onclick={() => (detailMsg = null)} class="text-xs font-semibold px-2.5 py-1 rounded-full border">× Tutup</button>
      </header>
      <div class="py-4 flex flex-col gap-4 text-xs">
        <div class="grid grid-cols-2 gap-3 p-3 rounded-xl bg-light-surface-container-low/80">
          <div><span class="text-light-on-surface-variant block">Penerima</span><strong class="font-mono">{detailMsg.recipientPhone}</strong></div>
          <div><span class="text-light-on-surface-variant block">Status</span><StatusBadge status={detailMsg.status} /></div>
          <div><span class="text-light-on-surface-variant block">Ref Eksternal</span><strong class="font-mono">{detailMsg.externalRefId ?? '-'}</strong></div>
          <div><span class="text-light-on-surface-variant block">Percobaan Retry</span><strong>{detailMsg.retryCount} / {detailMsg.maxRetries}</strong></div>
        </div>
        {#if detailMsg.lastError}
          <div class="p-3 rounded-xl bg-light-error-container text-light-on-error-container">
            <strong>Error Terakhir:</strong> {detailMsg.lastError}
          </div>
        {/if}
        <div>
          <h3 class="font-bold uppercase text-light-on-surface-variant mb-1">Isi Pesan</h3>
          <p class="p-3 rounded-xl border border-light-outline-variant/50 whitespace-pre-wrap">{detailMsg.content}</p>
        </div>
        <div>
          <h3 class="font-bold uppercase text-light-on-surface-variant mb-1">Riwayat Status (MessageLog)</h3>
          <ul class="flex flex-col gap-1.5">
            {#each detailMsg.logs ?? [] as log (log.id)}
              <li class="flex items-center justify-between p-2 rounded-lg bg-light-surface-container-low/70">
                <span><strong>[{log.status}]</strong> {log.detail ?? '-'}</span>
                <span class="font-mono text-[11px] text-light-on-surface-variant">{new Date(log.createdAt).toLocaleString('id-ID')}</span>
              </li>
            {/each}
          </ul>
        </div>
      </div>
    </dialog>
  </div>
{/if}

