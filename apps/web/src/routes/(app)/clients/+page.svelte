<script lang="ts">
  import { onMount } from 'svelte';
  import { Copy, KeyRound, Plus, RefreshCw, Trash2, Webhook } from 'lucide-svelte';
  import {
    PERMISSIONS,
    WEBHOOK_EVENTS,
    type ApiClient,
    type ApiClientWithSecret,
    type WaDevice
  } from '@wa-gateway/shared';
  import { apiFetch } from '$lib/api/eden.ts';
  import { toast } from '$lib/stores/toast.store.svelte.ts';
  import { hasPermission } from '$lib/utils/rbac.ts';

  let { data } = $props();

  let clients = $state<ApiClient[]>([]);
  let devices = $state<WaDevice[]>([]);
  let loading = $state(true);

  let showCreateModal = $state(false);
  let showWebhookModal = $state(false);
  let secretModalData = $state<{ title: string; value: string } | null>(null);
  let selectedClient = $state<ApiClient | null>(null);

  // Create Client Form
  let nama = $state('');
  let deskripsi = $state('');
  let defaultDeviceId = $state('');
  let rateLimitPerMinute = $state(60);
  let allowedIps = $state('');

  // Create Webhook Form
  let webhookUrl = $state('');
  let webhookEvents = $state<string[]>(['message.sent', 'message.failed', 'device.disconnected']);

  let canManage = $derived(hasPermission(data.user, PERMISSIONS.CLIENT_MANAGE));
  let canRotate = $derived(hasPermission(data.user, PERMISSIONS.CLIENT_ROTATE_KEY));

  async function loadAll() {
    loading = true;
    try {
      const [cRes, dRes] = await Promise.all([
        apiFetch<ApiClient[]>('/api/v1/clients'),
        apiFetch<WaDevice[]>('/api/v1/devices').catch(() => ({ data: [] as WaDevice[] }))
      ]);
      clients = cRes.data;
      devices = dRes.data;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat data aplikasi klien');
    } finally {
      loading = false;
    }
  }

  async function handleCreateClient(e: SubmitEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<ApiClientWithSecret>('/api/v1/clients', {
        method: 'POST',
        body: JSON.stringify({
          nama,
          deskripsi: deskripsi || null,
          defaultDeviceId: defaultDeviceId || null,
          rateLimitPerMinute: Number(rateLimitPerMinute),
          allowedIps: allowedIps || null
        })
      });
      showCreateModal = false;
      nama = '';
      deskripsi = '';
      allowedIps = '';
      secretModalData = {
        title: `API Key Baru — ${res.data.nama}`,
        value: res.data.apiKeyPlaintext
      };
      toast.success('Aplikasi Klien berhasil dibuat');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal membuat klien');
    }
  }

  async function handleRotateKey(client: ApiClient) {
    try {
      const res = await apiFetch<{ apiKeyPlaintext: string }>(`/api/v1/clients/${client.id}/rotate-key`, {
        method: 'POST'
      });
      secretModalData = {
        title: `API Key Baru (Hasil Rotasi) — ${client.nama}`,
        value: res.data.apiKeyPlaintext
      };
      toast.success('API Key berhasil dirotasi');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal merotasi API Key');
    }
  }

  async function handleAddWebhook(e: SubmitEvent) {
    e.preventDefault();
    if (!selectedClient) return;
    try {
      const res = await apiFetch<{ signingSecretPlaintext: string }>(
        `/api/v1/clients/${selectedClient.id}/webhooks`,
        {
          method: 'POST',
          body: JSON.stringify({ url: webhookUrl, events: webhookEvents })
        }
      );
      showWebhookModal = false;
      webhookUrl = '';
      secretModalData = {
        title: `Webhook Signing Secret (HMAC-SHA256) — ${selectedClient.nama}`,
        value: res.data.signingSecretPlaintext
      };
      toast.success('Endpoint webhook berhasil ditambahkan');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menambahkan webhook');
    }
  }

  async function deleteWebhook(clientId: string, webhookId: string) {
    try {
      await apiFetch(`/api/v1/clients/${clientId}/webhooks/${webhookId}`, { method: 'DELETE' });
      toast.success('Webhook berhasil dihapus');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menghapus webhook');
    }
  }

  function toggleEvent(ev: string) {
    if (webhookEvents.includes(ev)) {
      webhookEvents = webhookEvents.filter((e) => e !== ev);
    } else {
      webhookEvents = [...webhookEvents, ev];
    }
  }

  async function copyText(val: string) {
    await navigator.clipboard.writeText(val);
    toast.success('Berhasil disalin ke clipboard');
  }

  onMount(() => void loadAll());
</script>

<svelte:head>
  <title>API Keys &amp; Konfigurasi Webhook — SIGAP</title>
</svelte:head>

<section class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
  <div>
    <span class="text-xs font-semibold text-light-secondary dark:text-dark-secondary uppercase tracking-widest">
      MULTI-CLIENT INTEGRASI EKSTERNAL
    </span>
    <h1 class="font-headline text-2xl sm:text-3xl font-bold text-light-primary dark:text-dark-primary">
      API Keys &amp; Konfigurasi Webhook
    </h1>
  </div>
  {#if canManage}
    <button
      type="button"
      onclick={() => (showCreateModal = true)}
      class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold shadow-sm"
    >
      <Plus class="w-4 h-4" />
      <span>Buat API Key Klien Baru</span>
    </button>
  {/if}
</section>

{#if loading}
  <div class="p-8 text-center text-sm text-light-on-surface-variant">Memuat daftar aplikasi klien...</div>
{:else if clients.length === 0}
  <div class="bg-light-surface/75 dark:bg-dark-surface/75 border border-light-outline-variant/60 rounded-2xl p-10 text-center flex flex-col items-center gap-3">
    <KeyRound class="w-10 h-10 text-gold-accent" />
    <h3 class="font-title text-lg font-semibold">Belum Ada Aplikasi Klien</h3>
    <p class="text-sm text-light-on-surface-variant max-w-md">
      Daftarkan aplikasi eksternal (SERINDIT, SIMPEG, E-KINERJA, dll.) untuk mendapatkan header <code class="font-mono">X-API-Key</code>.
    </p>
  </div>
{:else}
  <section class="flex flex-col gap-5">
    {#each clients as client (client.id)}
      <article class="bg-light-surface/80 dark:bg-dark-surface/80 backdrop-blur-md border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div class="flex items-center gap-2.5">
              <h2 class="font-title text-lg font-bold text-light-primary dark:text-dark-primary">{client.nama}</h2>
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold {client.isActive ? 'bg-emerald-container text-on-emerald-container' : 'bg-light-error-container text-light-on-error-container'}">
                {client.isActive ? 'Aktif' : 'Nonaktif'}
              </span>
            </div>
            <p class="text-xs text-light-on-surface-variant mt-0.5">{client.deskripsi ?? 'Tanpa deskripsi'}</p>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            {#if canRotate}
              <button
                type="button"
                onclick={() => handleRotateKey(client)}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gold-accent/40 bg-gold-container/50 text-on-gold-container text-xs font-semibold"
              >
                <RefreshCw class="w-3.5 h-3.5" />
                <span>Rotate API Key</span>
              </button>
            {/if}
            {#if canManage}
              <button
                type="button"
                onclick={() => {
                  selectedClient = client;
                  showWebhookModal = true;
                }}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-light-outline-variant/70 text-xs font-semibold hover:bg-light-surface-container"
              >
                <Webhook class="w-3.5 h-3.5" />
                <span>Tambah Webhook</span>
              </button>
            {/if}
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 text-xs">
          <div>
            <span class="text-light-on-surface-variant block">Prefix API Key</span>
            <code class="font-mono font-semibold">{client.apiKeyPrefix}</code>
          </div>
          <div>
            <span class="text-light-on-surface-variant block">Default Device</span>
            <span class="font-semibold">{client.defaultDeviceName ?? 'Otomatis (aktif)'}</span>
          </div>
          <div>
            <span class="text-light-on-surface-variant block">Rate Limit &amp; Whitelist IP</span>
            <span class="font-mono font-semibold">{client.rateLimitPerMinute}/mnt • {client.allowedIps || 'Semua IP'}</span>
          </div>
          <div>
            <span class="text-light-on-surface-variant block">Terakhir Digunakan</span>
            <span class="font-mono">{client.lastUsedAt ? new Date(client.lastUsedAt).toLocaleString('id-ID') : 'Belum pernah'}</span>
          </div>
        </div>

        <!-- Daftar Webhook Klien -->
        {#if client.webhooks && client.webhooks.length > 0}
          <div class="pt-2 border-t border-light-outline-variant/40 flex flex-col gap-2">
            <h3 class="text-xs font-bold uppercase text-light-on-surface-variant">Endpoint Webhook ({client.webhooks.length})</h3>
            {#each client.webhooks as wh (wh.id)}
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant/50 text-xs">
                <div class="min-w-0">
                  <p class="font-mono font-semibold truncate">{wh.url}</p>
                  <div class="flex flex-wrap gap-1 mt-1">
                    {#each wh.events as ev}
                      <span class="px-2 py-0.5 rounded bg-light-primary-container/70 text-light-on-primary-container font-mono text-[10px]">
                        {ev}
                      </span>
                    {/each}
                  </div>
                </div>
                {#if canManage}
                  <button
                    type="button"
                    onclick={() => deleteWebhook(client.id, wh.id)}
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded text-light-error hover:bg-light-error-container/60 font-semibold shrink-0"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
      </article>
    {/each}
  </section>
{/if}

<!-- Modal Buat API Client -->
{#if showCreateModal}
  <div class="fixed inset-0 z-50 bg-light-primary/35 backdrop-blur-sm flex items-center justify-center p-4">
    <dialog open class="glass-dialog w-full max-w-md m-0 p-6">
      <header class="flex items-center justify-between pb-4 border-b border-light-outline-variant/50">
        <h2 class="font-headline text-lg font-bold">Buat API Key Klien Baru</h2>
        <button type="button" onclick={() => (showCreateModal = false)} class="text-xs font-semibold px-2.5 py-1 rounded-full border">× Tutup</button>
      </header>
      <form class="pt-4 flex flex-col gap-3.5" onsubmit={handleCreateClient}>
        <div>
          <label for="c-nama" class="text-xs font-semibold block mb-1">Nama Aplikasi Klien</label>
          <input id="c-nama" type="text" required bind:value={nama} placeholder="cth: Sistem Monitoring Dokumen" class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm" />
        </div>
        <div>
          <label for="c-desc" class="text-xs font-semibold block mb-1">Deskripsi</label>
          <input id="c-desc" type="text" bind:value={deskripsi} placeholder="Opsional" class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm" />
        </div>
        <div>
          <label for="c-dev" class="text-xs font-semibold block mb-1">Default Device WhatsApp</label>
          <select id="c-dev" bind:value={defaultDeviceId} class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm">
            <option value="">Otomatis (perangkat aktif)</option>
            {#each devices as dev (dev.id)}
              <option value={dev.id}>{dev.nama} ({dev.nomorWa ?? dev.status})</option>
            {/each}
          </select>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="c-rate" class="text-xs font-semibold block mb-1">Rate Limit / Menit</label>
            <input id="c-rate" type="number" min="1" max="1000" bind:value={rateLimitPerMinute} class="w-full px-3 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm" />
          </div>
          <div>
            <label for="c-ips" class="text-xs font-semibold block mb-1">Whitelist IP (Opsional)</label>
            <input id="c-ips" type="text" bind:value={allowedIps} placeholder="10.0.0.5, 192.168.1.10" class="w-full px-3 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm font-mono" />
          </div>
        </div>
        <footer class="pt-3 flex justify-end gap-2">
          <button type="button" onclick={() => (showCreateModal = false)} class="px-4 py-2 rounded-lg border text-sm font-semibold">Batal</button>
          <button type="submit" class="px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-sm font-semibold">Buat &amp; Hasilkan Key</button>
        </footer>
      </form>
    </dialog>
  </div>
{/if}

<!-- Modal Tambah Webhook -->
{#if showWebhookModal && selectedClient}
  <div class="fixed inset-0 z-50 bg-light-primary/35 backdrop-blur-sm flex items-center justify-center p-4">
    <dialog open class="glass-dialog w-full max-w-md m-0 p-6">
      <header class="flex items-center justify-between pb-4 border-b border-light-outline-variant/50">
        <h2 class="font-headline text-lg font-bold">Tambah Webhook — {selectedClient.nama}</h2>
        <button type="button" onclick={() => (showWebhookModal = false)} class="text-xs font-semibold px-2.5 py-1 rounded-full border">× Tutup</button>
      </header>
      <form class="pt-4 flex flex-col gap-4" onsubmit={handleAddWebhook}>
        <div>
          <label for="wh-url" class="text-xs font-semibold block mb-1">URL Callback Webhook</label>
          <input id="wh-url" type="url" required bind:value={webhookUrl} placeholder="https://app.internal.local/webhooks/wa" class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm font-mono" />
        </div>
        <div>
          <span class="text-xs font-semibold block mb-2">Event yang Dikirim</span>
          <div class="grid grid-cols-2 gap-2">
            {#each WEBHOOK_EVENTS as ev}
              <label class="flex items-center gap-2 text-xs p-2 rounded-lg border border-light-outline-variant/60 cursor-pointer">
                <input type="checkbox" checked={webhookEvents.includes(ev)} onchange={() => toggleEvent(ev)} />
                <span class="font-mono">{ev}</span>
              </label>
            {/each}
          </div>
        </div>
        <footer class="pt-2 flex justify-end gap-2">
          <button type="button" onclick={() => (showWebhookModal = false)} class="px-4 py-2 rounded-lg border text-sm font-semibold">Batal</button>
          <button type="submit" class="px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-sm font-semibold">Simpan Webhook</button>
        </footer>
      </form>
    </dialog>
  </div>
{/if}

<!-- Modal One-Time Secret Display (FR-13) -->
{#if secretModalData}
  <div class="fixed inset-0 z-50 bg-light-primary/40 backdrop-blur-sm flex items-center justify-center p-4">
    <dialog open class="glass-dialog w-full max-w-lg m-0 p-6">
      <h2 class="font-headline text-lg font-bold text-light-primary dark:text-dark-primary">{secretModalData.title}</h2>
      <p class="text-xs text-light-error font-semibold mt-1">
        Kunci ini hanya ditampilkan SATU KALI. Salin dan simpan di file .env aplikasi klien Anda sekarang!
      </p>
      <div class="mt-4 flex items-center gap-2 p-3 rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-gold-accent/50">
        <code class="flex-1 font-mono text-xs break-all select-all">{secretModalData.value}</code>
        <button
          type="button"
          onclick={() => secretModalData && copyText(secretModalData.value)}
          class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-light-primary text-light-on-primary text-xs font-semibold shrink-0"
        >
          <Copy class="w-3.5 h-3.5" />
          <span>Salin</span>
        </button>
      </div>
      <div class="mt-5 flex justify-end">
        <button type="button" onclick={() => (secretModalData = null)} class="px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-sm font-semibold">
          Saya Sudah Menyimpannya
        </button>
      </div>
    </dialog>
  </div>
{/if}

