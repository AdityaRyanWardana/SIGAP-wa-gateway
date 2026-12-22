<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { page } from '$app/state';
  import {
    AlertTriangle,
    BellRing,
    Clock,
    Layers,
    OctagonAlert,
    Plus,
    RefreshCw,
    ShieldCheck,
    Smartphone,
    TrendingUp
  } from 'lucide-svelte';
  import { PERMISSIONS, type DashboardSummary, type HealthLevel, type SystemHealth } from '@wa-gateway/shared';
  import { apiFetch } from '$lib/api/eden.ts';
  import { toast } from '$lib/stores/toast.store.svelte.ts';
  import { hasPermission } from '$lib/utils/rbac.ts';
  import StatusBadge from '$lib/components/StatusBadge.svelte';

  let { data } = $props();

  let range = $state<'today' | '7d' | '30d'>('today');
  let loading = $state(true);
  let summary = $state<DashboardSummary | null>(null);
  let liveHealth = $state<SystemHealth | null>(null);
  let updatingBaileys = $state(false);
  let healthPollTimer: ReturnType<typeof setInterval> | null = null;

  let health = $derived(liveHealth ?? summary?.health ?? null);
  let forbiddenAlert = $derived(page.url.searchParams.get('error') === 'forbidden');
  let canManageDevices = $derived(hasPermission(data.user, PERMISSIONS.DEVICE_MANAGE));
  let canUpdateEngine = $derived(hasPermission(data.user, PERMISSIONS.DEVICE_ENGINE_UPDATE));

  function formatRelativeTime(iso: string | null): string {
    if (!iso) return '-';
    const diffSec = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
    if (diffSec < 60) return `${diffSec} dtk lalu`;
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `${mins} mnt lalu`;
    return `${Math.floor(mins / 60)} jam lalu`;
  }

  async function refreshHealth() {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    try {
      const res = await apiFetch<SystemHealth>('/api/v1/system/health');
      liveHealth = res.data;
    } catch {
      // Abaikan error polling latar belakang
    }
  }

  async function loadSummary() {
    loading = true;
    try {
      const res = await apiFetch<DashboardSummary>(`/api/v1/dashboard/summary?range=${range}`);
      summary = res.data;
      if (res.data.health) {
        liveHealth = res.data.health;
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat ringkasan dashboard');
    } finally {
      loading = false;
    }
  }

  async function handleUpdateBaileys() {
    updatingBaileys = true;
    try {
      await apiFetch('/api/v1/system/baileys/update', { method: 'POST' });
      toast.success('Engine Baileys & protokol WA Web berhasil disinkronisasi tanpa memutus sesi');
      await loadSummary();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memperbarui Baileys');
    } finally {
      updatingBaileys = false;
    }
  }

  // Generate SVG polyline points from hourlyTraffic
  let chartPoints = $derived.by(() => {
    const traffic = summary?.hourlyTraffic ?? [];
    if (traffic.length === 0) return { sentLine: '', sentArea: '', failedLine: '', maxVal: 100 };
    const maxVal = Math.max(10, ...traffic.map((t) => Math.max(t.sent, t.failed)));
    const startX = 48;
    const endX = 700;
    const topY = 20;
    const baseY = 195;
    const step = traffic.length > 1 ? (endX - startX) / (traffic.length - 1) : 0;

    const sentCoords = traffic.map((t, i) => {
      const x = Math.round(startX + i * step);
      const y = Math.round(baseY - (t.sent / maxVal) * (baseY - topY));
      return `${x},${y}`;
    });
    const failedCoords = traffic.map((t, i) => {
      const x = Math.round(startX + i * step);
      const y = Math.round(baseY - (t.failed / maxVal) * (baseY - topY));
      return `${x},${y}`;
    });

    const sentLine = `M${sentCoords.join(' L')}`;
    const sentArea = `${sentLine} L${endX},${baseY} L${startX},${baseY} Z`;
    const failedLine = `M${failedCoords.join(' L')}`;
    return { sentLine, sentArea, failedLine, maxVal };
  });

  onMount(() => {
    void loadSummary();
    healthPollTimer = setInterval(() => void refreshHealth(), 10_000);
  });

  onDestroy(() => {
    if (healthPollTimer) clearInterval(healthPollTimer);
  });
</script>

<svelte:head>
  <title>Dashboard Utama — SIGAP — Sistem Gateway Alarm &amp; Pesan</title>
</svelte:head>

{#if forbiddenAlert}
  <div class="p-4 rounded-xl bg-light-error-container border border-light-error/30 text-light-on-error-container text-sm font-medium">
    Akses ditolak: Anda tidak memiliki izin untuk membuka halaman yang diminta.
  </div>
{/if}

<section class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
  <div class="flex flex-col gap-1">
    <span class="font-label text-xs font-semibold text-light-secondary dark:text-dark-secondary uppercase tracking-widest">
      RINGKASAN SISTEM
    </span>
    <h1 class="font-headline text-2xl sm:text-3xl font-bold text-light-primary dark:text-dark-primary">
      Dashboard SIGAP
    </h1>
  </div>
  <div class="flex items-center gap-2.5">
    <select
      aria-label="Filter Periode"
      bind:value={range}
      onchange={() => loadSummary()}
      class="px-3.5 py-2 rounded-lg bg-light-surface/85 dark:bg-dark-surface-container/85 backdrop-blur-md text-sm font-semibold text-light-primary dark:text-dark-on-surface border border-light-outline-variant/70"
    >
      <option value="today">Hari Ini</option>
      <option value="7d">7 Hari Terakhir</option>
      <option value="30d">30 Hari Terakhir</option>
    </select>
    {#if canManageDevices}
      <a
        href="/devices"
        class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-sm text-sm font-semibold hover:opacity-95"
      >
        <Plus class="w-4 h-4" />
        <span>Kelola Sesi</span>
      </a>
    {/if}
  </div>
</section>

<!-- 4 KPI Cards -->
<section aria-label="Indikator Kinerja Utama" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
  <article class="bg-light-surface/75 dark:bg-dark-surface/75 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant/60 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
    <header class="flex items-start justify-between gap-3">
      <div>
        <p class="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">Sesi Aktif</p>
        <h2 class="font-headline text-2xl font-bold text-light-primary dark:text-dark-primary tabular-nums mt-1">
          {summary ? `${summary.devices.connected} / ${summary.devices.total}` : '—'} Nomor
        </h2>
      </div>
      <div class="w-10 h-10 rounded-xl bg-gold-container/70 border border-gold-accent/30 flex items-center justify-center shrink-0">
        <Smartphone class="w-5 h-5 text-gold-accent" />
      </div>
    </header>
    <div class="flex items-center gap-1.5 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
      <span class="w-2 h-2 rounded-full bg-emerald-status"></span>
      <span>{summary?.devices.connecting ?? 0} perangkat sedang menyambungkan</span>
    </div>
  </article>

  <article class="bg-light-surface/75 dark:bg-dark-surface/75 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant/60 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
    <header class="flex items-start justify-between gap-3">
      <div>
        <p class="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">Pesan Terkirim</p>
        <h2 class="font-headline text-2xl font-bold text-light-primary dark:text-dark-primary tabular-nums mt-1">
          {summary?.kpi.sentToday.toLocaleString('id-ID') ?? '—'}
        </h2>
      </div>
      <div class="w-10 h-10 rounded-xl bg-gold-container/70 border border-gold-accent/30 flex items-center justify-center shrink-0">
        <BellRing class="w-5 h-5 text-gold-accent" />
      </div>
    </header>
    <div class="flex items-center gap-1.5 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
      <TrendingUp class="w-4 h-4 text-emerald-status" />
      <span>Total {summary?.kpi.totalToday.toLocaleString('id-ID') ?? 0} permintaan periode ini</span>
    </div>
  </article>

  <article class="bg-light-surface/75 dark:bg-dark-surface/75 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant/60 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
    <header class="flex items-start justify-between gap-3">
      <div>
        <p class="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">Antrean Menunggu</p>
        <h2 class="font-headline text-2xl font-bold text-light-primary dark:text-dark-primary tabular-nums mt-1">
          {summary?.kpi.queuedNow.toLocaleString('id-ID') ?? '—'} Job
        </h2>
      </div>
      <div class="w-10 h-10 rounded-xl bg-light-primary-container/70 border border-light-primary/15 flex items-center justify-center shrink-0">
        <Layers class="w-5 h-5 text-light-primary" />
      </div>
    </header>
    <div class="flex items-center gap-1.5 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
      <Clock class="w-4 h-4" />
      <span>Anti-ban throttling aktif di MariaDB queue</span>
    </div>
  </article>

  <article class="bg-light-surface/75 dark:bg-dark-surface/75 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant/60 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
    <header class="flex items-start justify-between gap-3">
      <div>
        <p class="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">Tingkat Keberhasilan</p>
        <h2 class="font-headline text-2xl font-bold text-light-primary dark:text-dark-primary tabular-nums mt-1">
          {summary ? `${summary.kpi.successRate}%` : '—'}
        </h2>
      </div>
      <div class="w-10 h-10 rounded-xl bg-emerald-container/80 border border-emerald-status/25 flex items-center justify-center shrink-0">
        <ShieldCheck class="w-5 h-5 text-emerald-status" />
      </div>
    </header>
    <p class="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
      {summary?.kpi.failedToday ?? 0} notifikasi gagal pada periode ini
    </p>
  </article>
</section>

<!-- Chart + Service Status -->
<section class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
  <article class="lg:col-span-8 bg-light-surface/75 dark:bg-dark-surface/75 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col justify-between gap-4">
    <header class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div>
        <h2 class="font-title text-base font-semibold text-light-primary dark:text-dark-primary">
          Trafik Notifikasi per Jam (Terkirim vs Gagal)
        </h2>
        <p class="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Distribusi pengiriman notifikasi WhatsApp (WIB / Asia-Jakarta)
        </p>
      </div>
      <div class="flex items-center gap-4 text-xs font-semibold">
        <span class="inline-flex items-center gap-1.5">
          <span class="w-2.5 h-2.5 rounded-full bg-light-primary dark:bg-dark-primary"></span>Terkirim
        </span>
        <span class="inline-flex items-center gap-1.5">
          <span class="w-2.5 h-2.5 rounded-full bg-light-error"></span>Gagal
        </span>
      </div>
    </header>

    <div class="w-full pt-2">
      <svg viewBox="0 0 720 230" class="w-full h-56 overflow-visible" role="img" aria-label="Grafik trafik notifikasi">
        <defs>
          <linearGradient id="sigapAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#13233A" stop-opacity="0.18"></stop>
            <stop offset="100%" stop-color="#13233A" stop-opacity="0.0"></stop>
          </linearGradient>
        </defs>
        <g class="text-light-outline" font-size="11">
          <line x1="48" y1="20" x2="700" y2="20" stroke="currentColor" stroke-opacity="0.18" stroke-dasharray="4 4"></line>
          <text x="38" y="24" text-anchor="end" fill="currentColor">{chartPoints.maxVal}</text>
          <line x1="48" y1="108" x2="700" y2="108" stroke="currentColor" stroke-opacity="0.18" stroke-dasharray="4 4"></line>
          <text x="38" y="112" text-anchor="end" fill="currentColor">{Math.round(chartPoints.maxVal / 2)}</text>
          <line x1="48" y1="195" x2="700" y2="195" stroke="currentColor" stroke-opacity="0.28"></line>
          <text x="38" y="199" text-anchor="end" fill="currentColor">0</text>
        </g>
        {#if chartPoints.sentArea}
          <path d={chartPoints.sentArea} fill="url(#sigapAreaGrad)"></path>
          <path d={chartPoints.sentLine} fill="none" stroke="#13233A" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"></path>
          <path d={chartPoints.failedLine} fill="none" stroke="#BA1A1A" stroke-width="2" stroke-linecap="round"></path>
        {/if}
        <g class="text-light-on-surface-variant" font-family="Spline Sans Mono, monospace" font-size="11">
          <text x="48" y="218" text-anchor="middle" fill="currentColor">00:00</text>
          <text x="178" y="218" text-anchor="middle" fill="currentColor">04:00</text>
          <text x="308" y="218" text-anchor="middle" fill="currentColor">08:00</text>
          <text x="438" y="218" text-anchor="middle" fill="currentColor">12:00</text>
          <text x="568" y="218" text-anchor="middle" fill="currentColor">16:00</text>
          <text x="700" y="218" text-anchor="end" fill="currentColor">22:00</text>
        </g>
      </svg>
    </div>
  </article>

  <article class="lg:col-span-4 bg-light-surface/75 dark:bg-dark-surface/75 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
    <header class="flex items-start justify-between gap-2">
      <div>
        <h2 class="font-title text-base font-semibold text-light-primary dark:text-dark-primary">Status Layanan &amp; Engine</h2>
        <p class="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">Kesehatan worker &amp; Baileys Multi-Device</p>
      </div>
      {#if health}
        <span class="text-[11px] font-mono text-light-on-surface-variant" title="Terakhir diperiksa">
          {formatRelativeTime(health.checkedAt)}
        </span>
      {/if}
    </header>

    {#snippet serviceBadge(label: string, level: HealthLevel, text: string)}
      <span
        class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold {level === 'ok'
          ? 'bg-emerald-container text-on-emerald-container'
          : level === 'degraded'
            ? 'bg-amber-container text-on-amber-container'
            : 'bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container'}"
      >
        <span
          class="w-2 h-2 rounded-full {level === 'ok'
            ? 'bg-emerald-status'
            : level === 'degraded'
              ? 'bg-amber-status'
              : 'bg-light-error dark:bg-dark-error'}"
        ></span>
        {label}: {text}
      </span>
    {/snippet}

    <div class="flex flex-wrap gap-2">
      {#if health}
        {@render serviceBadge(
          'WA Engine',
          health.engine.level,
          health.engine.updating
            ? 'Updating'
            : `${health.engine.connectedSessions}/${health.engine.activeDevices} tersambung`
        )}
        {@render serviceBadge(
          'Worker',
          health.worker.level,
          health.worker.paused
            ? 'Dijeda'
            : health.worker.level === 'down'
              ? 'Macet'
              : 'Online'
        )}
        {@render serviceBadge(
          'MariaDB',
          health.database.level,
          health.database.latencyMs !== null ? `${health.database.latencyMs} ms` : 'Offline'
        )}
      {:else}
        <span class="text-xs text-light-on-surface-variant">Memuat status layanan...</span>
      {/if}
    </div>

    {#if health}
      <div class="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 border border-light-outline-variant/40 text-[11px]">
        <div>
          <span class="text-light-on-surface-variant block">Tick Worker</span>
          <span class="font-mono font-semibold">{formatRelativeTime(health.worker.lastTickAt)}</span>
        </div>
        <div>
          <span class="text-light-on-surface-variant block">In-Flight / Antrean</span>
          <span class="font-mono font-semibold">{health.worker.inFlight} / {health.worker.queuedTotal}</span>
        </div>
        <div>
          <span class="text-light-on-surface-variant block">Uptime API</span>
          <span class="font-mono font-semibold">{Math.floor(health.uptimeSec / 60)} mnt</span>
        </div>
      </div>

      {#if health.alerts.length > 0}
        <ul class="flex flex-col gap-1.5">
          {#each health.alerts.slice(0, 3) as alert (alert.code + (alert.deviceId ?? ''))}
            <li
              class="flex items-start gap-2 p-2 rounded-lg text-xs border {alert.level === 'critical'
                ? 'bg-light-error-container/60 text-light-on-error-container border-light-error/30 dark:bg-dark-error-container/50 dark:text-dark-on-error-container'
                : 'bg-amber-container/60 text-on-amber-container border-amber-status/30'}"
            >
              {#if alert.level === 'critical'}
                <OctagonAlert class="w-3.5 h-3.5 shrink-0 mt-0.5" />
              {:else}
                <AlertTriangle class="w-3.5 h-3.5 shrink-0 mt-0.5" />
              {/if}
              <span class="flex-1 leading-snug">{alert.message}</span>
              {#if alert.deviceId}
                <a href="/devices" class="underline font-semibold shrink-0">Cek</a>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    {/if}

    <!-- Baileys Engine Status (FR-11a) -->
    <div class="flex items-center justify-between gap-2 p-3 rounded-xl bg-emerald-container/40 dark:bg-dark-tertiary-container/30 border border-emerald-status/25">
      <div class="min-w-0">
        <p class="text-xs font-semibold text-light-primary dark:text-dark-on-surface">Baileys WA Engine</p>
        <p class="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
          v{summary?.baileys.currentVersion ?? '6.7.16'} • WA Web v{summary?.baileys.waWebVersion ?? '-'}
        </p>
      </div>
      {#if canUpdateEngine}
        <button
          type="button"
          disabled={updatingBaileys}
          onclick={handleUpdateBaileys}
          class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-light-surface/95 dark:bg-dark-surface-container border border-emerald-status/40 text-on-emerald-container dark:text-dark-tertiary text-xs font-semibold shrink-0 hover:bg-emerald-container/60 disabled:opacity-60"
        >
          <RefreshCw class="w-3.5 h-3.5 {updatingBaileys ? 'animate-spin' : ''}" />
          <span>{updatingBaileys ? 'Sync...' : 'Sync Engine'}</span>
        </button>
      {/if}
    </div>

    <div class="pt-3 border-t border-light-outline-variant/50 flex flex-col gap-2">
      <h3 class="text-[11px] font-bold text-light-on-surface-variant uppercase tracking-wider">Aktivitas Terbaru</h3>
      {#if loading}
        <p class="text-xs text-light-on-surface-variant">Memuat aktivitas...</p>
      {:else if !summary || summary.recentActivities.length === 0}
        <p class="text-xs text-light-on-surface-variant">Belum ada riwayat pengiriman notifikasi.</p>
      {:else}
        <ul class="flex flex-col gap-2 max-h-48 overflow-y-auto pr-1">
          {#each summary.recentActivities.slice(0, 5) as act (act.id)}
            <li class="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 border border-light-outline-variant/40 text-xs">
              <div class="min-w-0">
                <p class="font-semibold text-light-primary dark:text-dark-on-surface truncate">
                  {act.recipientPhone} • {act.apiClientName ?? 'Web Panel'}
                </p>
                <p class="text-light-on-surface-variant truncate">{act.content}</p>
              </div>
              <StatusBadge status={act.status} />
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </article>
</section>

<!-- Ringkasan Sesi Nomor -->
<section aria-label="Ringkasan Sesi Nomor" class="bg-light-surface/75 dark:bg-dark-surface/75 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant/60 rounded-2xl shadow-sm overflow-hidden">
  <header class="px-6 py-4 border-b border-light-outline-variant/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
    <div>
      <h2 class="font-title text-base font-semibold text-light-primary dark:text-dark-primary">Ringkasan Sesi Nomor WhatsApp</h2>
      <p class="text-xs text-light-on-surface-variant">Menampilkan {summary?.devices.total ?? 0} perangkat terdaftar pada SIGAP</p>
    </div>
    <a href="/devices" class="text-xs font-semibold text-light-primary dark:text-dark-primary hover:underline">
      Buka Manajemen Sesi →
    </a>
  </header>
  <div class="overflow-x-auto">
    <table class="w-full text-left border-collapse text-sm">
      <thead>
        <tr class="border-b border-light-outline-variant/60 bg-light-surface-container-low/60 dark:bg-dark-surface-container-low/60 text-xs uppercase text-light-on-surface-variant">
          <th class="px-6 py-3">Nama Sesi</th>
          <th class="px-6 py-3">Nomor WhatsApp</th>
          <th class="px-6 py-3">Status</th>
          <th class="px-6 py-3">Antrean</th>
          <th class="px-6 py-3">Rate Limit</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-light-outline-variant/40">
        {#if !summary || summary.devices.items.length === 0}
          <tr>
            <td colspan="5" class="px-6 py-8 text-center text-light-on-surface-variant">
              Belum ada perangkat WhatsApp terdaftar. Tambahkan perangkat di menu Sesi WhatsApp.
            </td>
          </tr>
        {:else}
          {#each summary.devices.items as dev (dev.id)}
            <tr class="hover:bg-light-surface-container-low/50 dark:hover:bg-dark-surface-container-low/50">
              <td class="px-6 py-3.5 font-semibold text-light-primary dark:text-dark-on-surface">{dev.nama}</td>
              <td class="px-6 py-3.5 font-mono text-xs">{dev.nomorWa ?? '-'}</td>
              <td class="px-6 py-3.5"><StatusBadge status={dev.status} /></td>
              <td class="px-6 py-3.5 tabular-nums">{dev.queuedCount ?? 0} pesan</td>
              <td class="px-6 py-3.5 text-xs text-light-on-surface-variant">{dev.maxPerMinute}/mnt ({dev.delayMinMs}-{dev.delayMaxMs}ms)</td>
            </tr>
          {/each}
        {/if}
      </tbody>
    </table>
  </div>
</section>

