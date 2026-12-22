<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import {
    Plus,
    QrCode,
    RefreshCw,
    Send,
    Smartphone,
    Unplug,
    Wrench
  } from 'lucide-svelte';
  import {
    PERMISSIONS,
    type BaileysEngineStatus,
    type DeviceHealth,
    type SystemHealth,
    type WaDevice
  } from '@wa-gateway/shared';
  import { apiFetch } from '$lib/api/eden.ts';
  import { toast } from '$lib/stores/toast.store.svelte.ts';
  import { hasPermission } from '$lib/utils/rbac.ts';
  import StatusBadge from '$lib/components/StatusBadge.svelte';

  let { data } = $props();

  let devices = $state<WaDevice[]>([]);
  let deviceHealthMap = $state<Record<string, DeviceHealth>>({});
  let baileys = $state<BaileysEngineStatus | null>(null);
  let loading = $state(true);
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  // Modals
  let showCreateModal = $state(false);
  let showQrModal = $state(false);
  let showTestModal = $state(false);
  let selectedDevice = $state<WaDevice | null>(null);

  // Forms
  let formNama = $state('');
  let formDelayMin = $state(2000);
  let formDelayMax = $state(5000);
  let formMaxPerMin = $state(15);
  let pairingPhone = $state('');
  let testTo = $state('');
  let testMessage = $state('Halo, ini adalah pesan uji coba dari SIGAP WhatsApp Gateway.');
  let busy = $state(false);

  let canManage = $derived(hasPermission(data.user, PERMISSIONS.DEVICE_MANAGE));
  let canTestSend = $derived(hasPermission(data.user, PERMISSIONS.DEVICE_TEST_SEND));
  let canUpdateEngine = $derived(hasPermission(data.user, PERMISSIONS.DEVICE_ENGINE_UPDATE));

  async function loadAll(silent = false, checkOnline = false) {
    if (!silent) loading = true;
    try {
      const versionUrl = checkOnline
        ? '/api/v1/system/baileys/version?check=true'
        : '/api/v1/system/baileys/version';
      const [devRes, engRes, healthRes] = await Promise.all([
        apiFetch<WaDevice[]>('/api/v1/devices'),
        apiFetch<BaileysEngineStatus>(versionUrl),
        apiFetch<SystemHealth>('/api/v1/system/health').catch(() => null)
      ]);
      devices = devRes.data;
      baileys = engRes.data;
      if (healthRes?.data?.devices) {
        const map: Record<string, DeviceHealth> = {};
        for (const dh of healthRes.data.devices) {
          map[dh.deviceId] = dh;
        }
        deviceHealthMap = map;
      }

      if (selectedDevice) {
        const refreshed = devices.find((d) => d.id === selectedDevice?.id);
        if (refreshed) selectedDevice = refreshed;
      }
    } catch (err) {
      if (!silent) toast.error(err instanceof Error ? err.message : 'Gagal memuat perangkat');
    } finally {
      loading = false;
    }
  }

  async function createDevice(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    try {
      await apiFetch('/api/v1/devices', {
        method: 'POST',
        body: JSON.stringify({
          nama: formNama,
          delayMinMs: Number(formDelayMin),
          delayMaxMs: Number(formDelayMax),
          maxPerMinute: Number(formMaxPerMin)
        })
      });
      toast.success('Perangkat WhatsApp baru berhasil ditambahkan');
      showCreateModal = false;
      formNama = '';
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menambahkan perangkat');
    } finally {
      busy = false;
    }
  }

  async function startConnect(device: WaDevice, usePairing = false) {
    selectedDevice = device;
    showQrModal = true;
    try {
      await apiFetch(`/api/v1/devices/${device.id}/connect`, {
        method: 'POST',
        body: JSON.stringify(usePairing && pairingPhone ? { pairingPhone } : {})
      });
      toast.success('Inisiasi koneksi dimulai, menunggu QR Code...');
      await loadAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memulai koneksi');
    }
  }

  async function handleReconnect(device: WaDevice) {
    try {
      await apiFetch(`/api/v1/devices/${device.id}/reconnect`, { method: 'POST' });
      toast.success(`Menyambungkan ulang ${device.nama}...`);
      await loadAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyambungkan ulang');
    }
  }

  async function handleDisconnect(device: WaDevice) {
    try {
      await apiFetch(`/api/v1/devices/${device.id}/disconnect`, { method: 'POST' });
      toast.warning(`Sesi ${device.nama} telah diputuskan & kredensial dibersihkan`);
      await loadAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memutuskan sesi');
    }
  }

  async function handleTestSend(e: SubmitEvent) {
    e.preventDefault();
    if (!selectedDevice) return;
    busy = true;
    try {
      await apiFetch(`/api/v1/devices/${selectedDevice.id}/test-send`, {
        method: 'POST',
        body: JSON.stringify({ to: testTo, message: testMessage })
      });
      toast.success('Pesan uji coba masuk antrean pengiriman');
      showTestModal = false;
      testTo = '';
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengirim pesan uji coba');
    } finally {
      busy = false;
    }
  }

  async function checkOrUpdateBaileys(runUpdate = false) {
    busy = true;
    try {
      if (runUpdate) {
        const wasUpdateAvailable = baileys?.updateAvailable ?? false;
        const res = await apiFetch<BaileysEngineStatus>('/api/v1/system/baileys/update', { method: 'POST' });
        baileys = res.data;
        if (wasUpdateAvailable || res.data.currentVersion !== baileys?.currentVersion) {
          toast.success(
            `Baileys diperbarui ke v${res.data.currentVersion}. Engine sedang restart otomatis (~5 detik)...`
          );
          setTimeout(() => void loadAll(true, true), 5500);
        } else {
          toast.success('Protokol WA Web & engine Baileys berhasil disinkronisasi tanpa menghapus sesi');
        }
      } else {
        const res = await apiFetch<BaileysEngineStatus>('/api/v1/system/baileys/version?check=true');
        baileys = res.data;
        if (res.data.lastCheckError) {
          toast.warning(res.data.lastCheckError);
        } else if (res.data.updateAvailable) {
          toast.success(`Versi baru Baileys v${res.data.latestVersion} tersedia`);
        } else {
          toast.success(`Baileys sudah versi terbaru (v${res.data.currentVersion})`);
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memeriksa/memperbarui engine Baileys');
    } finally {
      busy = false;
    }
  }

  async function toggleAutoPatch() {
    if (!baileys) return;
    const nextVal = !baileys.autoPatchEnabled;
    busy = true;
    try {
      const res = await apiFetch<BaileysEngineStatus>('/api/v1/system/baileys/settings', {
        method: 'PUT',
        body: JSON.stringify({ autoPatchEnabled: nextVal })
      });
      baileys = res.data;
      toast.success(
        nextVal ? 'Auto-Patch otomatis Baileys diaktifkan (cek tiap 6 jam)' : 'Auto-Patch otomatis dinonaktifkan'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan Auto-Patch');
    } finally {
      busy = false;
    }
  }

  onMount(() => {
    void loadAll(false, true);
    // FR-09: Polling berkala untuk pembaruan status & QR Code realtime
    pollTimer = setInterval(() => void loadAll(true, false), 4000);
  });

  onDestroy(() => {
    if (pollTimer) clearInterval(pollTimer);
  });
</script>

<svelte:head>
  <title>Manajemen Sesi WhatsApp — SIGAP</title>
</svelte:head>

<section class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
  <div>
    <span class="text-xs font-semibold text-light-secondary dark:text-dark-secondary uppercase tracking-widest">
      MULTI-SESSION BAILEYS
    </span>
    <h1 class="font-headline text-2xl sm:text-3xl font-bold text-light-primary dark:text-dark-primary">
      Manajemen Sesi WhatsApp
    </h1>
  </div>
  {#if canManage}
    <button
      type="button"
      onclick={() => (showCreateModal = true)}
      class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold shadow-sm"
    >
      <Plus class="w-4 h-4" />
      <span>Tambah Perangkat WA</span>
    </button>
  {/if}
</section>

<!-- Baileys Engine & Auto-Patch Card (FR-11a) -->
<section class="bg-light-surface/80 dark:bg-dark-surface/80 backdrop-blur-md border border-emerald-status/30 rounded-2xl p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
  <div class="flex items-start gap-3.5">
    <div class="w-11 h-11 rounded-xl bg-emerald-container flex items-center justify-center shrink-0">
      <Wrench class="w-5 h-5 text-emerald-status" />
    </div>
    <div>
      <div class="flex items-center gap-2">
        <h2 class="font-title text-base font-semibold text-light-primary dark:text-dark-primary">
          Baileys WA Engine &amp; Auto-Patch
        </h2>
        {#if baileys?.updateAvailable}
          <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-gold-container text-on-gold-container border border-gold-accent/40">
            Update v{baileys.latestVersion} Tersedia
          </span>
        {/if}
      </div>
      <p class="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
        Library: v{baileys?.currentVersion ?? '7.2.2'} (Terbaru: v{baileys?.latestVersion ?? '7.2.2'}) • Protokol WA Web: v{baileys?.waWebVersion ?? '-'}
      </p>
      <p class="text-xs text-light-on-surface-variant mt-1">
        Sesi tersimpan aman di volume Docker persisten (<code class="font-mono">/app/storage/wa-sessions</code>).
      </p>
      {#if baileys?.lastCheckError}
        <p class="text-xs text-amber-status mt-1 font-medium">
          ⚠️ {baileys.lastCheckError}
        </p>
      {/if}
    </div>
  </div>
  {#if canUpdateEngine}
    <div class="flex flex-wrap items-center gap-2 shrink-0">
      <button
        type="button"
        disabled={busy}
        onclick={toggleAutoPatch}
        class="px-3 py-2 rounded-lg border text-xs font-semibold transition-colors {baileys?.autoPatchEnabled
          ? 'bg-emerald-container/60 border-emerald-status/40 text-on-emerald-container'
          : 'border-light-outline-variant/70 text-light-on-surface-variant hover:bg-light-surface-container'}"
        title="Otomatis cek & update Baileys setiap 6 jam tanpa menghapus sesi"
      >
        Auto-Patch: {baileys?.autoPatchEnabled ? 'Aktif' : 'Nonaktif'}
      </button>
      <button
        type="button"
        disabled={busy}
        onclick={() => checkOrUpdateBaileys(false)}
        class="px-3.5 py-2 rounded-lg border border-light-outline-variant/70 text-xs font-semibold hover:bg-light-surface-container"
      >
        Cek Versi
      </button>
      <button
        type="button"
        disabled={busy}
        onclick={() => checkOrUpdateBaileys(true)}
        class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-status text-white text-xs font-semibold shadow-sm hover:opacity-95 disabled:opacity-60"
      >
        <RefreshCw class="w-3.5 h-3.5 {busy ? 'animate-spin' : ''}" />
        <span>
          {baileys?.updateAvailable
            ? `Update ke v${baileys.latestVersion} & Restart`
            : 'Sync Protokol & Restart Engine'}
        </span>
      </button>
    </div>
  {/if}
</section>

<!-- Daftar Perangkat WA -->
{#if loading}
  <div class="p-8 text-center text-sm text-light-on-surface-variant">Memuat daftar perangkat...</div>
{:else if devices.length === 0}
  <div class="bg-light-surface/75 dark:bg-dark-surface/75 border border-light-outline-variant/60 rounded-2xl p-10 text-center flex flex-col items-center gap-3">
    <Smartphone class="w-10 h-10 text-gold-accent" />
    <h3 class="font-title text-lg font-semibold">Belum Ada Perangkat WhatsApp</h3>
    <p class="text-sm text-light-on-surface-variant max-w-md">
      Tambahkan perangkat WhatsApp pertama Anda lalu pindai QR Code atau gunakan Pairing Code untuk mulai mengirim notifikasi.
    </p>
  </div>
{:else}
  <section class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
    {#each devices as dev (dev.id)}
      {@const dh = deviceHealthMap[dev.id]}
      <article class="bg-light-surface/80 dark:bg-dark-surface/80 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant/60 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 class="font-title text-base font-bold text-light-primary dark:text-dark-primary">{dev.nama}</h2>
            <p class="font-mono text-xs text-light-on-surface-variant mt-0.5">{dev.nomorWa ?? 'Belum terhubung'}</p>
          </div>
          <StatusBadge status={dev.status} />
        </div>

        <div class="grid grid-cols-2 gap-2 p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 text-xs">
          <div>
            <span class="text-light-on-surface-variant block">Jeda Anti-Ban</span>
            <span class="font-mono font-semibold">{dev.delayMinMs}–{dev.delayMaxMs} ms</span>
          </div>
          <div>
            <span class="text-light-on-surface-variant block">Laju / Antrean</span>
            <span class="font-mono font-semibold">
              {dh ? `${dh.sentLastMinute}/${dev.maxPerMinute}` : `${dev.maxPerMinute}`}/mnt • {dev.queuedCount ?? 0} job
            </span>
          </div>
          {#if dh}
            <div class="col-span-2 flex flex-wrap items-center gap-2 pt-1 border-t border-light-outline-variant/30 text-[11px]">
              {#if dh.reconnectAttempts > 0}
                <span class="px-2 py-0.5 rounded-full font-semibold {dh.reconnectAttempts >= 3 ? 'bg-amber-container text-on-amber-container' : 'bg-light-surface-container text-light-on-surface-variant'}">
                  Reconnect {dh.reconnectAttempts}×
                </span>
              {/if}
              {#if dh.lastDisconnectReason && dev.status !== 'connected'}
                <span class="text-light-error dark:text-dark-error truncate" title={dh.lastDisconnectAt ?? ''}>
                  Putus: {dh.lastDisconnectReason}
                </span>
              {/if}
              {#if dh.lastSentAt}
                <span class="text-light-on-surface-variant">
                  Kirim terakhir: {new Date(dh.lastSentAt).toLocaleTimeString('id-ID')}
                </span>
              {/if}
              {#if dh.lastError}
                <span class="text-light-error dark:text-dark-error truncate w-full" title={dh.lastError}>
                  Error: {dh.lastError}
                </span>
              {/if}
            </div>
          {/if}
        </div>

        <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant/40">
          {#if canManage}
            {#if dev.status !== 'connected'}
              <button
                type="button"
                onclick={() => startConnect(dev)}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold"
              >
                <QrCode class="w-3.5 h-3.5" />
                <span>Hubungkan / QR</span>
              </button>
            {:else}
              <button
                type="button"
                onclick={() => handleReconnect(dev)}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-light-outline-variant/70 text-xs font-semibold hover:bg-light-surface-container"
              >
                <RefreshCw class="w-3.5 h-3.5" />
                <span>Reconnect</span>
              </button>
            {/if}

            <button
              type="button"
              onclick={() => handleDisconnect(dev)}
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-light-error border border-light-error/30 hover:bg-light-error-container/50 text-xs font-semibold"
            >
              <Unplug class="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          {/if}

          {#if canTestSend && dev.status === 'connected'}
            <button
              type="button"
              onclick={() => {
                selectedDevice = dev;
                showTestModal = true;
              }}
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gold-container text-on-gold-container border border-gold-accent/30 text-xs font-semibold ml-auto"
            >
              <Send class="w-3.5 h-3.5" />
              <span>Test Kirim</span>
            </button>
          {/if}
        </div>
      </article>
    {/each}
  </section>
{/if}

<!-- Modal Tambah Perangkat -->
{#if showCreateModal}
  <div class="fixed inset-0 z-50 bg-light-primary/35 backdrop-blur-sm flex items-center justify-center p-4">
    <dialog open class="glass-dialog w-full max-w-md m-0 p-6">
      <header class="flex items-center justify-between pb-4 border-b border-light-outline-variant/50">
        <h2 class="font-headline text-lg font-bold">Tambah Perangkat WhatsApp</h2>
        <button type="button" onclick={() => (showCreateModal = false)} class="text-xs font-semibold px-2.5 py-1 rounded-full border">× Tutup</button>
      </header>
      <form class="pt-4 flex flex-col gap-3.5" onsubmit={createDevice}>
        <div>
          <label for="dev-nama" class="text-xs font-semibold block mb-1">Nama Sesi / Perangkat</label>
          <input id="dev-nama" type="text" required bind:value={formNama} placeholder="cth: Notifikasi Operasional" class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="dev-min" class="text-xs font-semibold block mb-1">Delay Min (ms)</label>
            <input id="dev-min" type="number" min="500" bind:value={formDelayMin} class="w-full px-3 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm" />
          </div>
          <div>
            <label for="dev-max" class="text-xs font-semibold block mb-1">Delay Max (ms)</label>
            <input id="dev-max" type="number" min="500" bind:value={formDelayMax} class="w-full px-3 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm" />
          </div>
        </div>
        <div>
          <label for="dev-rate" class="text-xs font-semibold block mb-1">Maksimal Pesan / Menit</label>
          <input id="dev-rate" type="number" min="1" max="120" bind:value={formMaxPerMin} class="w-full px-3 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm" />
        </div>
        <footer class="pt-3 flex justify-end gap-2">
          <button type="button" onclick={() => (showCreateModal = false)} class="px-4 py-2 rounded-lg border text-sm font-semibold">Batal</button>
          <button type="submit" disabled={busy} class="px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-sm font-semibold">Simpan</button>
        </footer>
      </form>
    </dialog>
  </div>
{/if}

<!-- Modal QR Code / Pairing Code -->
{#if showQrModal && selectedDevice}
  <div class="fixed inset-0 z-50 bg-light-primary/35 backdrop-blur-sm flex items-center justify-center p-4">
    <dialog open class="glass-dialog w-full max-w-md m-0 p-6">
      <header class="flex items-center justify-between pb-4 border-b border-light-outline-variant/50">
        <h2 class="font-headline text-lg font-bold">Hubungkan {selectedDevice.nama}</h2>
        <button type="button" onclick={() => (showQrModal = false)} class="text-xs font-semibold px-2.5 py-1 rounded-full border">× Tutup</button>
      </header>
      <div class="py-5 flex flex-col items-center gap-4 text-center">
        <StatusBadge status={selectedDevice.status} />
        {#if selectedDevice.status === 'connected'}
          <p class="text-sm text-emerald-status font-semibold">
            Perangkat berhasil terhubung ({selectedDevice.nomorWa})!
          </p>
        {:else if selectedDevice.qrCode}
          <img src={selectedDevice.qrCode} alt="QR Code WhatsApp" class="w-60 h-60 rounded-xl border border-light-outline-variant/60 bg-white p-2" />
          <p class="text-xs text-light-on-surface-variant">
            Buka WhatsApp di ponsel → Perangkat Tertaut → Tautkan Perangkat → Pindai QR Code ini.
          </p>
        {:else if selectedDevice.pairingCode}
          <div class="px-6 py-4 rounded-xl bg-gold-container text-on-gold-container font-mono text-2xl font-bold tracking-widest">
            {selectedDevice.pairingCode}
          </div>
          <p class="text-xs text-light-on-surface-variant">Masukkan Pairing Code di aplikasi WhatsApp ponsel Anda.</p>
        {:else}
          <p class="text-sm text-light-on-surface-variant">Menyiapkan QR Code dari server WhatsApp...</p>
        {/if}

        <div class="w-full pt-3 border-t border-light-outline-variant/40 flex gap-2">
          <input
            type="text"
            bind:value={pairingPhone}
            placeholder="Opsional: 628123... untuk Pairing Code"
            class="flex-1 px-3 py-1.5 rounded-lg border border-light-outline-variant/80 text-xs bg-light-surface dark:bg-dark-surface-container"
          />
          <button
            type="button"
            onclick={() => selectedDevice && startConnect(selectedDevice, true)}
            class="px-3 py-1.5 rounded-lg bg-light-surface-container text-xs font-semibold border"
          >
            Pairing Code
          </button>
        </div>
      </div>
    </dialog>
  </div>
{/if}

<!-- Modal Test Kirim Pesan (FR-11) -->
{#if showTestModal && selectedDevice}
  <div class="fixed inset-0 z-50 bg-light-primary/35 backdrop-blur-sm flex items-center justify-center p-4">
    <dialog open class="glass-dialog w-full max-w-md m-0 p-6">
      <header class="flex items-center justify-between pb-4 border-b border-light-outline-variant/50">
        <h2 class="font-headline text-lg font-bold">Uji Kirim — {selectedDevice.nama}</h2>
        <button type="button" onclick={() => (showTestModal = false)} class="text-xs font-semibold px-2.5 py-1 rounded-full border">× Tutup</button>
      </header>
      <form class="pt-4 flex flex-col gap-3.5" onsubmit={handleTestSend}>
        <div>
          <label for="test-to" class="text-xs font-semibold block mb-1">Nomor WhatsApp Tujuan</label>
          <input id="test-to" type="text" required bind:value={testTo} placeholder="081234567890" class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm font-mono" />
        </div>
        <div>
          <label for="test-msg" class="text-xs font-semibold block mb-1">Isi Pesan Uji Coba</label>
          <textarea id="test-msg" rows="4" required bind:value={testMessage} class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm"></textarea>
        </div>
        <footer class="pt-2 flex justify-end gap-2">
          <button type="button" onclick={() => (showTestModal = false)} class="px-4 py-2 rounded-lg border text-sm font-semibold">Batal</button>
          <button type="submit" disabled={busy} class="px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-sm font-semibold">Kirim Sekarang</button>
        </footer>
      </form>
    </dialog>
  </div>
{/if}

