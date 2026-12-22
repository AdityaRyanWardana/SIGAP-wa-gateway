<script lang="ts">
  import { onMount } from 'svelte';
  import { Copy, Search } from 'lucide-svelte';
  import type { Permission } from '@wa-gateway/shared';
  import { apiFetch } from '$lib/api/eden.ts';
  import { toast } from '$lib/stores/toast.store.svelte.ts';

  let permissions = $state<Permission[]>([]);
  let loading = $state(true);
  let search = $state('');
  let activeGroup = $state('Semua');

  let groups = $derived(['Semua', ...Array.from(new Set(permissions.map((p) => p.grup)))]);

  let filtered = $derived(
    permissions.filter((p) => {
      const matchGroup = activeGroup === 'Semua' || p.grup === activeGroup;
      const q = search.trim().toLowerCase();
      const matchQuery =
        !q ||
        p.kode.toLowerCase().includes(q) ||
        p.nama.toLowerCase().includes(q) ||
        (p.deskripsi ?? '').toLowerCase().includes(q);
      return matchGroup && matchQuery;
    })
  );

  async function copyCode(kode: string) {
    await navigator.clipboard.writeText(kode);
    toast.success(`Kode "${kode}" disalin`);
  }

  onMount(async () => {
    try {
      const res = await apiFetch<Permission[]>('/api/v1/akses/daftar-akses');
      permissions = res.data;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat katalog akses');
    } finally {
      loading = false;
    }
  });
</script>

<svelte:head>
  <title>Daftar Akses (Permission Catalog) — SIGAP</title>
</svelte:head>

<section class="flex flex-col gap-1">
  <span class="text-xs font-semibold text-light-secondary dark:text-dark-secondary uppercase tracking-widest">
    KATALOG PERMISSION GRANULAR (READ-ONLY)
  </span>
  <h1 class="font-headline text-2xl sm:text-3xl font-bold text-light-primary dark:text-dark-primary">
    Daftar Kode Hak Akses (Permissions)
  </h1>
</section>

<section class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
  <div class="flex flex-wrap gap-1.5">
    {#each groups as g}
      <button
        type="button"
        onclick={() => (activeGroup = g)}
        class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors {activeGroup === g
          ? 'bg-light-primary text-light-on-primary border-light-primary'
          : 'bg-light-surface/80 dark:bg-dark-surface-container border-light-outline-variant/60 text-light-on-surface-variant'}"
      >
        {g}
      </button>
    {/each}
  </div>

  <div class="relative w-full sm:w-64">
    <Search class="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
    <input
      type="text"
      bind:value={search}
      placeholder="Cari kode permission..."
      class="w-full pl-9 pr-3 py-2 rounded-lg border border-light-outline-variant/70 bg-light-surface dark:bg-dark-surface-container text-xs"
    />
  </div>
</section>

<section class="bg-light-surface/80 dark:bg-dark-surface/80 backdrop-blur-md border border-light-outline-variant/60 rounded-2xl shadow-sm overflow-hidden">
  <div class="overflow-x-auto">
    <table class="w-full text-left border-collapse text-sm">
      <thead>
        <tr class="border-b border-light-outline-variant/60 bg-light-surface-container-low/60 text-xs uppercase text-light-on-surface-variant">
          <th class="px-6 py-3">Grup</th>
          <th class="px-6 py-3">Kode Permission</th>
          <th class="px-6 py-3">Nama &amp; Deskripsi</th>
          <th class="px-6 py-3 text-right">Salin</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-light-outline-variant/40">
        {#if loading}
          <tr><td colspan="4" class="px-6 py-8 text-center text-light-on-surface-variant">Memuat katalog...</td></tr>
        {:else}
          {#each filtered as p (p.id)}
            <tr class="hover:bg-light-surface-container-low/40">
              <td class="px-6 py-3 text-xs font-semibold text-light-on-surface-variant">{p.grup}</td>
              <td class="px-6 py-3">
                <code class="font-mono text-xs font-bold px-2.5 py-1 rounded bg-light-primary-container/70 text-light-on-primary-container">
                  {p.kode}
                </code>
              </td>
              <td class="px-6 py-3">
                <div class="font-semibold text-xs">{p.nama}</div>
                <div class="text-xs text-light-on-surface-variant">{p.deskripsi ?? '-'}</div>
              </td>
              <td class="px-6 py-3 text-right">
                <button
                  type="button"
                  onclick={() => copyCode(p.kode)}
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-light-outline-variant/70 text-xs font-semibold hover:bg-light-surface-container"
                >
                  <Copy class="w-3.5 h-3.5" />
                  <span>Salin</span>
                </button>
              </td>
            </tr>
          {/each}
        {/if}
      </tbody>
    </table>
  </div>
</section>

