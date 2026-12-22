<script lang="ts">
  import { onMount } from 'svelte';
  import { Plus, Shield, Trash2, Users } from 'lucide-svelte';
  import { PERMISSIONS, type Permission, type Role } from '@wa-gateway/shared';
  import { apiFetch } from '$lib/api/eden.ts';
  import { toast } from '$lib/stores/toast.store.svelte.ts';
  import { hasPermission } from '$lib/utils/rbac.ts';

  let { data } = $props();

  let roles = $state<Role[]>([]);
  let allPermissions = $state<Permission[]>([]);
  let loading = $state(true);

  let showModal = $state(false);
  let editingRole = $state<Role | null>(null);
  let nama = $state('');
  let deskripsi = $state('');
  let selectedPermIds = $state<number[]>([]);

  let canManageRoles = $derived(hasPermission(data.user, PERMISSIONS.AKSES_ROLE_MANAGE));

  let groupedPermissions = $derived.by(() => {
    const map = new Map<string, Permission[]>();
    for (const p of allPermissions) {
      const list = map.get(p.grup) ?? [];
      list.push(p);
      map.set(p.grup, list);
    }
    return Array.from(map.entries());
  });

  async function loadAll() {
    loading = true;
    try {
      const [rRes, pRes] = await Promise.all([
        apiFetch<Role[]>('/api/v1/akses/peran'),
        apiFetch<Permission[]>('/api/v1/akses/daftar-akses')
      ]);
      roles = rRes.data;
      allPermissions = pRes.data;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat data peran');
    } finally {
      loading = false;
    }
  }

  function openCreate() {
    editingRole = null;
    nama = '';
    deskripsi = '';
    selectedPermIds = [];
    showModal = true;
  }

  function openEdit(role: Role) {
    editingRole = role;
    nama = role.nama;
    deskripsi = role.deskripsi ?? '';
    selectedPermIds = (role.permissions ?? []).map((p) => p.id);
    showModal = true;
  }

  function togglePerm(id: number) {
    if (selectedPermIds.includes(id)) {
      selectedPermIds = selectedPermIds.filter((x) => x !== id);
    } else {
      selectedPermIds = [...selectedPermIds, id];
    }
  }

  function toggleGroup(perms: Permission[]) {
    const ids = perms.map((p) => p.id);
    const allChecked = ids.every((id) => selectedPermIds.includes(id));
    if (allChecked) {
      selectedPermIds = selectedPermIds.filter((id) => !ids.includes(id));
    } else {
      selectedPermIds = Array.from(new Set([...selectedPermIds, ...ids]));
    }
  }

  function toggleAll() {
    if (selectedPermIds.length === allPermissions.length) {
      selectedPermIds = [];
    } else {
      selectedPermIds = allPermissions.map((p) => p.id);
    }
  }

  async function saveRole(e: SubmitEvent) {
    e.preventDefault();
    try {
      if (editingRole) {
        await apiFetch(`/api/v1/akses/peran/${editingRole.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            nama,
            deskripsi: deskripsi || null,
            permissionIds: selectedPermIds
          })
        });
        toast.success('Peran & Permission Matrix diperbarui secara realtime');
      } else {
        await apiFetch('/api/v1/akses/peran', {
          method: 'POST',
          body: JSON.stringify({
            nama,
            deskripsi: deskripsi || null,
            permissionIds: selectedPermIds
          })
        });
        toast.success('Peran kustom berhasil dibuat');
      }
      showModal = false;
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan peran');
    }
  }

  async function deleteRole(role: Role) {
    try {
      await apiFetch(`/api/v1/akses/peran/${role.id}`, { method: 'DELETE' });
      toast.success(`Peran "${role.nama}" berhasil dihapus`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menghapus peran');
    }
  }

  onMount(() => void loadAll());
</script>

<svelte:head>
  <title>Manajemen Peran &amp; Hak Akses — SIGAP</title>
</svelte:head>

<section class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
  <div>
    <span class="text-xs font-semibold text-light-secondary dark:text-dark-secondary uppercase tracking-widest">
      PERMISSION MATRIX &amp; PROPAGASI REALTIME
    </span>
    <h1 class="font-headline text-2xl sm:text-3xl font-bold text-light-primary dark:text-dark-primary">
      Manajemen Peran &amp; Hak Akses
    </h1>
  </div>
  {#if canManageRoles}
    <button
      type="button"
      onclick={openCreate}
      class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold shadow-sm"
    >
      <Plus class="w-4 h-4" />
      <span>Tambah Peran Kustom</span>
    </button>
  {/if}
</section>

{#if loading}
  <div class="p-8 text-center text-sm text-light-on-surface-variant">Memuat daftar peran...</div>
{:else}
  <section class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
    {#each roles as role (role.id)}
      <article class="bg-light-surface/80 dark:bg-dark-surface/80 backdrop-blur-md border border-light-outline-variant/60 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
        <div>
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-2">
              <Shield class="w-5 h-5 text-gold-accent shrink-0" />
              <h2 class="font-title text-base font-bold text-light-primary dark:text-dark-primary">{role.nama}</h2>
            </div>
            {#if role.isSystem}
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gold-container text-on-gold-container">
                SUPER ADMIN
              </span>
            {/if}
          </div>
          <p class="text-xs text-light-on-surface-variant mt-2">{role.deskripsi ?? 'Peran kustom Dynamic RBAC'}</p>
          <div class="mt-3 flex items-center gap-3 text-xs text-light-on-surface-variant">
            <span class="inline-flex items-center gap-1"><Users class="w-3.5 h-3.5" /> {role.userCount ?? 0} pengguna</span>
            <span>•</span>
            <span>{role.permissions?.length ?? 0} izin aktif</span>
          </div>
        </div>

        {#if canManageRoles}
          <div class="pt-3 border-t border-light-outline-variant/40 flex items-center justify-between">
            <button
              type="button"
              onclick={() => openEdit(role)}
              class="px-3 py-1.5 rounded-lg bg-light-primary/10 text-light-primary dark:text-dark-primary text-xs font-semibold hover:bg-light-primary/20"
            >
              Atur Permission Matrix
            </button>
            {#if !role.isSystem}
              <button
                type="button"
                onclick={() => deleteRole(role)}
                class="p-1.5 rounded-lg text-light-error hover:bg-light-error-container/60"
                aria-label="Hapus peran"
              >
                <Trash2 class="w-4 h-4" />
              </button>
            {/if}
          </div>
        {/if}
      </article>
    {/each}
  </section>
{/if}

<!-- Modal Permission Matrix (FR-05 & FR-05a) -->
{#if showModal}
  <div class="fixed inset-0 z-50 bg-light-primary/35 backdrop-blur-sm flex items-center justify-center p-4">
    <dialog open class="glass-dialog w-full max-w-2xl m-0 p-6 max-h-[90vh] overflow-y-auto">
      <header class="flex items-center justify-between pb-4 border-b border-light-outline-variant/50">
        <h2 class="font-headline text-lg font-bold">
          {editingRole ? `Atur Hak Akses — ${editingRole.nama}` : 'Buat Peran Kustom Baru'}
        </h2>
        <button type="button" onclick={() => (showModal = false)} class="text-xs font-semibold px-2.5 py-1 rounded-full border">× Tutup</button>
      </header>
      <form class="pt-4 flex flex-col gap-4" onsubmit={saveRole}>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label for="r-nama" class="text-xs font-semibold block mb-1">Nama Peran</label>
            <input
              id="r-nama"
              type="text"
              required
              disabled={editingRole?.isSystem}
              bind:value={nama}
              placeholder="cth: Auditor Notifikasi"
              class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm disabled:opacity-60"
            />
          </div>
          <div>
            <label for="r-desc" class="text-xs font-semibold block mb-1">Deskripsi</label>
            <input id="r-desc" type="text" bind:value={deskripsi} class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm" />
          </div>
        </div>

        {#if !editingRole?.isSystem}
          <div class="flex items-center justify-between pt-2 border-t border-light-outline-variant/40">
            <span class="text-xs font-bold uppercase text-light-on-surface-variant">
              Permission Matrix ({selectedPermIds.length} / {allPermissions.length} dipilih)
            </span>
            <button type="button" onclick={toggleAll} class="text-xs font-semibold text-gold-accent hover:underline">
              {selectedPermIds.length === allPermissions.length ? 'Hapus Semua' : 'Pilih Semua'}
            </button>
          </div>

          <div class="flex flex-col gap-3">
            {#each groupedPermissions as [grup, perms]}
              <div class="p-3.5 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 border border-light-outline-variant/50">
                <div class="flex items-center justify-between mb-2">
                  <span class="text-xs font-bold text-light-primary dark:text-dark-primary">{grup}</span>
                  <button type="button" onclick={() => toggleGroup(perms)} class="text-[11px] font-semibold text-light-on-surface-variant hover:text-light-primary">
                    Toggle Grup
                  </button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {#each perms as p (p.id)}
                    <label class="flex items-start gap-2 text-xs p-2 rounded-lg bg-light-surface/90 dark:bg-dark-surface-container border border-light-outline-variant/40 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedPermIds.includes(p.id)}
                        onchange={() => togglePerm(p.id)}
                        class="mt-0.5"
                      />
                      <div>
                        <code class="font-mono font-bold text-[11px]">{p.kode}</code>
                        <span class="block text-[11px] text-light-on-surface-variant">{p.nama}</span>
                      </div>
                    </label>
                  {/each}
                </div>
              </div>
            {/each}
          </div>
        {:else}
          <p class="p-3 rounded-xl bg-gold-container/60 text-on-gold-container text-xs">
            Peran Administrator Utama memiliki Super Admin Bypass otomatis dan dilindungi agar tidak dapat dicabut hak aksesnya.
          </p>
        {/if}

        <footer class="pt-3 border-t border-light-outline-variant/50 flex justify-end gap-2">
          <button type="button" onclick={() => (showModal = false)} class="px-4 py-2 rounded-lg border text-sm font-semibold">Batal</button>
          <button type="submit" class="px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-sm font-semibold">
            Simpan &amp; Terapkan Realtime
          </button>
        </footer>
      </form>
    </dialog>
  </div>
{/if}

