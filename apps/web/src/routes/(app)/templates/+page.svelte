<script lang="ts">
  import { onMount } from 'svelte';
  import { Edit, Eye, FileText, Plus, Trash2 } from 'lucide-svelte';
  import { PERMISSIONS, type MessageTemplate } from '@wa-gateway/shared';
  import { apiFetch } from '$lib/api/eden.ts';
  import { toast } from '$lib/stores/toast.store.svelte.ts';
  import { hasPermission } from '$lib/utils/rbac.ts';

  let { data } = $props();

  let templates = $state<MessageTemplate[]>([]);
  let loading = $state(true);

  let showModal = $state(false);
  let editingId = $state<string | null>(null);
  let kode = $state('');
  let nama = $state('');
  let isiPesan = $state('Halo {{nama}}, kode verifikasi Anda adalah {{kode}}.');
  let sampleValues = $state<Record<string, string>>({});

  let canManage = $derived(hasPermission(data.user, PERMISSIONS.TEMPLATE_MANAGE));

  // FR-16: Deteksi otomatis variabel {{...}} & live preview
  let detectedVars = $derived.by(() => {
    const regex = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
    const set = new Set<string>();
    let m: RegExpExecArray | null;
    while ((m = regex.exec(isiPesan)) !== null) {
      if (m[1]) set.add(m[1]);
    }
    return Array.from(set);
  });

  let livePreview = $derived(
    isiPesan.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key: string) => {
      const val = sampleValues[key];
      return val && val.trim() ? val : full;
    })
  );

  async function loadTemplates() {
    loading = true;
    try {
      const res = await apiFetch<MessageTemplate[]>('/api/v1/templates');
      templates = res.data;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat template pesan');
    } finally {
      loading = false;
    }
  }

  function openCreate() {
    editingId = null;
    kode = '';
    nama = '';
    isiPesan = 'Halo {{nama}}, pengingat jadwal {{agenda}} pada {{waktu}}.';
    sampleValues = {};
    showModal = true;
  }

  function openEdit(tpl: MessageTemplate) {
    editingId = tpl.id;
    kode = tpl.kode;
    nama = tpl.nama;
    isiPesan = tpl.isiPesan;
    sampleValues = {};
    showModal = true;
  }

  async function saveTemplate(e: SubmitEvent) {
    e.preventDefault();
    try {
      if (editingId) {
        await apiFetch(`/api/v1/templates/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({ nama, isiPesan })
        });
        toast.success('Template pesan berhasil diperbarui');
      } else {
        await apiFetch('/api/v1/templates', {
          method: 'POST',
          body: JSON.stringify({ kode, nama, isiPesan })
        });
        toast.success('Template pesan baru berhasil ditambahkan');
      }
      showModal = false;
      await loadTemplates();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan template');
    }
  }

  async function toggleActive(tpl: MessageTemplate) {
    try {
      await apiFetch(`/api/v1/templates/${tpl.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !tpl.isActive })
      });
      toast.success(tpl.isActive ? 'Template dinonaktifkan' : 'Template diaktifkan');
      await loadTemplates();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengubah status template');
    }
  }

  async function deleteTemplate(tpl: MessageTemplate) {
    try {
      await apiFetch(`/api/v1/templates/${tpl.id}`, { method: 'DELETE' });
      toast.success('Template berhasil dihapus');
      await loadTemplates();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Template tidak dapat dihapus');
    }
  }

  onMount(() => void loadTemplates());
</script>

<svelte:head>
  <title>Template Pesan Pengingat — SIGAP</title>
</svelte:head>

<section class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
  <div>
    <span class="text-xs font-semibold text-light-secondary dark:text-dark-secondary uppercase tracking-widest">
      PLACEHOLDER DINAMIS &#123;&#123;VARIABEL&#125;&#125;
    </span>
    <h1 class="font-headline text-2xl sm:text-3xl font-bold text-light-primary dark:text-dark-primary">
      Template Pesan Pengingat
    </h1>
  </div>
  {#if canManage}
    <button
      type="button"
      onclick={openCreate}
      class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold shadow-sm"
    >
      <Plus class="w-4 h-4" />
      <span>Tambah Template</span>
    </button>
  {/if}
</section>

{#if loading}
  <div class="p-8 text-center text-sm text-light-on-surface-variant">Memuat template pesan...</div>
{:else if templates.length === 0}
  <div class="bg-light-surface/75 dark:bg-dark-surface/75 border border-light-outline-variant/60 rounded-2xl p-10 text-center flex flex-col items-center gap-3">
    <FileText class="w-10 h-10 text-gold-accent" />
    <h3 class="font-title text-lg font-semibold">Belum Ada Template Pesan</h3>
  </div>
{:else}
  <section class="grid grid-cols-1 md:grid-cols-2 gap-5">
    {#each templates as tpl (tpl.id)}
      <article class="bg-light-surface/80 dark:bg-dark-surface/80 backdrop-blur-md border border-light-outline-variant/60 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
        <div>
          <div class="flex items-start justify-between gap-2">
            <div>
              <code class="text-xs font-mono font-bold px-2 py-0.5 rounded bg-gold-container text-on-gold-container">
                {tpl.kode}
              </code>
              <h2 class="font-title text-base font-bold text-light-primary dark:text-dark-primary mt-1.5">
                {tpl.nama}
              </h2>
            </div>
            <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold {tpl.isActive ? 'bg-emerald-container text-on-emerald-container' : 'bg-light-surface-container text-light-on-surface-variant'}">
              {tpl.isActive ? 'Aktif' : 'Nonaktif'}
            </span>
          </div>

          <p class="mt-3 p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 text-xs whitespace-pre-wrap leading-relaxed border border-light-outline-variant/40">
            {tpl.isiPesan}
          </p>

          {#if tpl.variabel.length > 0}
            <div class="mt-3 flex flex-wrap gap-1.5">
              {#each tpl.variabel as v}
                <span class="px-2 py-0.5 rounded-md bg-light-primary-container/70 text-light-on-primary-container font-mono text-[11px]">
                  &#123;&#123;{v}&#125;&#125;
                </span>
              {/each}
            </div>
          {/if}
        </div>

        {#if canManage}
          <div class="pt-3 border-t border-light-outline-variant/40 flex items-center justify-between gap-2">
            <button
              type="button"
              onclick={() => toggleActive(tpl)}
              class="text-xs font-semibold text-light-on-surface-variant hover:text-light-primary"
            >
              {tpl.isActive ? 'Nonaktifkan' : 'Aktifkan'}
            </button>
            <div class="flex items-center gap-2">
              <button
                type="button"
                onclick={() => openEdit(tpl)}
                class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-light-outline-variant/70 text-xs font-semibold"
              >
                <Edit class="w-3.5 h-3.5" />
                <span>Edit &amp; Pratinjau</span>
              </button>
              <button
                type="button"
                onclick={() => deleteTemplate(tpl)}
                class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-light-error hover:bg-light-error-container/60 text-xs font-semibold"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        {/if}
      </article>
    {/each}
  </section>
{/if}

{#if showModal}
  <div class="fixed inset-0 z-50 bg-light-primary/35 backdrop-blur-sm flex items-center justify-center p-4">
    <dialog open class="glass-dialog w-full max-w-2xl m-0 p-6 max-h-[90vh] overflow-y-auto">
      <header class="flex items-center justify-between pb-4 border-b border-light-outline-variant/50">
        <h2 class="font-headline text-lg font-bold">{editingId ? 'Edit Template Pesan' : 'Tambah Template Pesan'}</h2>
        <button type="button" onclick={() => (showModal = false)} class="text-xs font-semibold px-2.5 py-1 rounded-full border">× Tutup</button>
      </header>
      <form class="pt-4 grid grid-cols-1 md:grid-cols-2 gap-5" onsubmit={saveTemplate}>
        <div class="flex flex-col gap-3.5">
          <div>
            <label for="tpl-kode" class="text-xs font-semibold block mb-1">Kode Unik Template</label>
            <input
              id="tpl-kode"
              type="text"
              required
              disabled={Boolean(editingId)}
              bind:value={kode}
              placeholder="NOTIF_APPROVAL"
              class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm font-mono uppercase disabled:opacity-60"
            />
          </div>
          <div>
            <label for="tpl-nama" class="text-xs font-semibold block mb-1">Nama Template</label>
            <input id="tpl-nama" type="text" required bind:value={nama} placeholder="Notifikasi Persetujuan" class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm" />
          </div>
          <div>
            <label for="tpl-isi" class="text-xs font-semibold block mb-1">Isi Pesan (gunakan &#123;&#123;variabel&#125;&#125;)</label>
            <textarea id="tpl-isi" rows="5" required bind:value={isiPesan} class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm"></textarea>
          </div>
        </div>

        <!-- Live Preview Panel (FR-16) -->
        <div class="flex flex-col gap-3 p-4 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 border border-light-outline-variant/50">
          <div class="flex items-center gap-1.5 text-xs font-bold text-light-primary dark:text-dark-primary">
            <Eye class="w-4 h-4 text-gold-accent" />
            <span>Pratinjau Langsung ({detectedVars.length} variabel)</span>
          </div>
          {#each detectedVars as v}
            <div>
              <label for="var-{v}" class="text-[11px] font-mono text-light-on-surface-variant block mb-0.5">&#123;&#123;{v}&#125;&#125;</label>
              <input
                id="var-{v}"
                type="text"
                placeholder="Contoh nilai {v}"
                value={sampleValues[v] ?? ''}
                oninput={(e) => {
                  sampleValues = { ...sampleValues, [v]: (e.target as HTMLInputElement).value };
                }}
                class="w-full px-2.5 py-1.5 rounded-md border border-light-outline-variant/70 bg-light-surface dark:bg-dark-surface-container text-xs"
              />
            </div>
          {/each}
          <div class="mt-auto p-3 rounded-xl bg-emerald-container/50 border border-emerald-status/30 text-xs whitespace-pre-wrap">
            {livePreview}
          </div>
        </div>

        <footer class="md:col-span-2 pt-3 border-t border-light-outline-variant/50 flex justify-end gap-2">
          <button type="button" onclick={() => (showModal = false)} class="px-4 py-2 rounded-lg border text-sm font-semibold">Batal</button>
          <button type="submit" class="px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-sm font-semibold">Simpan Template</button>
        </footer>
      </form>
    </dialog>
  </div>
{/if}

