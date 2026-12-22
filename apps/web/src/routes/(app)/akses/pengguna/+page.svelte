<script lang="ts">
  import { onMount } from 'svelte';
  import { KeyRound, Plus, Search, Sparkles, UserCheck, UserX } from 'lucide-svelte';
  import { PERMISSIONS, type PaginationMeta, type Role, type User } from '@wa-gateway/shared';
  import { apiFetch, apiFetchList } from '$lib/api/eden.ts';
  import { toast } from '$lib/stores/toast.store.svelte.ts';
  import { hasPermission } from '$lib/utils/rbac.ts';

  let { data } = $props();

  let users = $state<User[]>([]);
  let roles = $state<Role[]>([]);
  let meta = $state<PaginationMeta>({ page: 1, limit: 20, total: 0, totalPages: 1 });
  let loading = $state(true);

  let search = $state('');
  let roleFilter = $state('');
  let statusFilter = $state('');
  let pageNum = $state(1);

  let showModal = $state(false);
  let editingUser = $state<User | null>(null);
  let formName = $state('');
  let formEmail = $state('');
  let formPassword = $state('');
  let formRoleId = $state<string>('');

  let resetResult = $state<{ email: string; password: string } | null>(null);

  let canManageUsers = $derived(hasPermission(data.user, PERMISSIONS.AKSES_USER_MANAGE));

  async function loadAll() {
    loading = true;
    try {
      const p = new URLSearchParams({ page: String(pageNum), limit: '20' });
      if (search.trim()) p.set('search', search.trim());
      if (roleFilter) p.set('roleId', roleFilter);
      if (statusFilter) p.set('status', statusFilter);

      const [uRes, rRes] = await Promise.all([
        apiFetchList<User>(`/api/v1/akses/pengguna?${p.toString()}`),
        apiFetch<Role[]>('/api/v1/akses/peran')
      ]);
      users = uRes.data;
      meta = uRes.meta;
      roles = rRes.data;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat data pengguna');
    } finally {
      loading = false;
    }
  }

  function openCreate() {
    editingUser = null;
    formName = '';
    formEmail = '';
    formPassword = '';
    formRoleId = roles[0] ? String(roles[0].id) : '';
    showModal = true;
  }

  function openEdit(u: User) {
    editingUser = u;
    formName = u.name;
    formEmail = u.email;
    formPassword = '';
    formRoleId = u.roleId ? String(u.roleId) : '';
    showModal = true;
  }

  async function generatePassword() {
    try {
      const res = await apiFetch<{ password: string }>('/api/v1/akses/generate-password');
      formPassword = res.data.password;
      toast.success('Kata sandi kuat 12 karakter dibuat');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal membuat kata sandi');
    }
  }

  async function saveUser(e: SubmitEvent) {
    e.preventDefault();
    try {
      if (editingUser) {
        await apiFetch(`/api/v1/akses/pengguna/${editingUser.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: formName,
            roleId: formRoleId ? Number(formRoleId) : null
          })
        });
        toast.success('Data pengguna berhasil diperbarui');
      } else {
        await apiFetch('/api/v1/akses/pengguna', {
          method: 'POST',
          body: JSON.stringify({
            name: formName,
            email: formEmail,
            password: formPassword,
            roleId: formRoleId ? Number(formRoleId) : null
          })
        });
        toast.success('Pengguna baru berhasil ditambahkan');
      }
      showModal = false;
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan pengguna');
    }
  }

  async function toggleActive(u: User) {
    try {
      await apiFetch(`/api/v1/akses/pengguna/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !u.isActive })
      });
      toast.success(u.isActive ? 'Pengguna dinonaktifkan & sesi diinvalidasi' : 'Pengguna diaktifkan kembali');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengubah status pengguna');
    }
  }

  async function handleResetPassword(u: User) {
    try {
      const res = await apiFetch<{ temporaryPassword: string }>(`/api/v1/akses/pengguna/${u.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({})
      });
      resetResult = { email: u.email, password: res.data.temporaryPassword };
      toast.success('Kata sandi direset & sesi lama pengguna diinvalidasi');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mereset kata sandi');
    }
  }

  onMount(() => void loadAll());
</script>

<svelte:head>
  <title>Manajemen Pengguna — SIGAP</title>
</svelte:head>

<section class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
  <div>
    <span class="text-xs font-semibold text-light-secondary dark:text-dark-secondary uppercase tracking-widest">
      DYNAMIC RBAC &amp; KEAMANAN AKUN
    </span>
    <h1 class="font-headline text-2xl sm:text-3xl font-bold text-light-primary dark:text-dark-primary">
      Manajemen Pengguna
    </h1>
  </div>
  {#if canManageUsers}
    <button
      type="button"
      onclick={openCreate}
      class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold shadow-sm"
    >
      <Plus class="w-4 h-4" />
      <span>Tambah Pengguna Baru</span>
    </button>
  {/if}
</section>

<!-- Filter -->
<section class="bg-light-surface/80 dark:bg-dark-surface/80 border border-light-outline-variant/60 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
  <div class="relative sm:col-span-2">
    <Search class="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
    <input type="text" bind:value={search} placeholder="Cari nama atau email..." class="w-full pl-9 pr-3 py-2 rounded-lg border border-light-outline-variant/70 bg-light-surface dark:bg-dark-surface-container text-xs" />
  </div>
  <select bind:value={roleFilter} class="px-3 py-2 rounded-lg border border-light-outline-variant/70 bg-light-surface dark:bg-dark-surface-container text-xs">
    <option value="">Semua Peran</option>
    {#each roles as r (r.id)}
      <option value={String(r.id)}>{r.nama}</option>
    {/each}
  </select>
  <div class="flex gap-2">
    <select bind:value={statusFilter} class="flex-1 px-3 py-2 rounded-lg border border-light-outline-variant/70 bg-light-surface dark:bg-dark-surface-container text-xs">
      <option value="">Semua Status</option>
      <option value="active">Aktif</option>
      <option value="inactive">Nonaktif</option>
    </select>
    <button type="button" onclick={() => { pageNum = 1; void loadAll(); }} class="px-3.5 py-2 rounded-lg bg-light-primary text-light-on-primary text-xs font-semibold">Cari</button>
  </div>
</section>

<!-- Tabel Pengguna -->
<section class="bg-light-surface/80 dark:bg-dark-surface/80 border border-light-outline-variant/60 rounded-2xl shadow-sm overflow-hidden">
  <div class="overflow-x-auto">
    <table class="w-full text-left border-collapse text-sm">
      <thead>
        <tr class="border-b border-light-outline-variant/60 bg-light-surface-container-low/60 text-xs uppercase text-light-on-surface-variant">
          <th class="px-6 py-3">Pengguna</th>
          <th class="px-6 py-3">Peran</th>
          <th class="px-6 py-3">Status</th>
          <th class="px-6 py-3">Token Ver.</th>
          {#if canManageUsers}
            <th class="px-6 py-3 text-right">Aksi</th>
          {/if}
        </tr>
      </thead>
      <tbody class="divide-y divide-light-outline-variant/40">
        {#if loading}
          <tr><td colspan="5" class="px-6 py-8 text-center text-light-on-surface-variant">Memuat pengguna...</td></tr>
        {:else}
          {#each users as u (u.id)}
            <tr class="hover:bg-light-surface-container-low/40">
              <td class="px-6 py-3.5">
                <div class="font-semibold text-light-primary dark:text-dark-on-surface">{u.name}</div>
                <div class="text-xs text-light-on-surface-variant">{u.email}</div>
              </td>
              <td class="px-6 py-3.5">
                <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gold-container/70 text-on-gold-container">
                  {u.roleName ?? 'Tanpa Peran'}
                </span>
              </td>
              <td class="px-6 py-3.5">
                <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold {u.isActive ? 'bg-emerald-container text-on-emerald-container' : 'bg-light-error-container text-light-on-error-container'}">
                  {u.isActive ? 'Aktif' : 'Nonaktif'}
                </span>
              </td>
              <td class="px-6 py-3.5 font-mono text-xs">v{u.tokenVersion}</td>
              {#if canManageUsers}
                <td class="px-6 py-3.5 text-right whitespace-nowrap space-x-1">
                  <button type="button" onclick={() => openEdit(u)} class="px-2.5 py-1 rounded border text-xs font-semibold">Edit</button>
                  <button type="button" onclick={() => handleResetPassword(u)} class="inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-semibold">
                    <KeyRound class="w-3 h-3" /> Reset Sandi
                  </button>
                  <button type="button" onclick={() => toggleActive(u)} class="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold {u.isActive ? 'text-light-error hover:bg-light-error-container/50' : 'text-emerald-status hover:bg-emerald-container/50'}">
                    {#if u.isActive}<UserX class="w-3.5 h-3.5" /> Nonaktifkan{:else}<UserCheck class="w-3.5 h-3.5" /> Aktifkan{/if}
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

<!-- Modal Tambah / Edit Pengguna -->
{#if showModal}
  <div class="fixed inset-0 z-50 bg-light-primary/35 backdrop-blur-sm flex items-center justify-center p-4">
    <dialog open class="glass-dialog w-full max-w-md m-0 p-6">
      <header class="flex items-center justify-between pb-4 border-b border-light-outline-variant/50">
        <h2 class="font-headline text-lg font-bold">{editingUser ? 'Edit Pengguna' : 'Tambah Pengguna Baru'}</h2>
        <button type="button" onclick={() => (showModal = false)} class="text-xs font-semibold px-2.5 py-1 rounded-full border">× Tutup</button>
      </header>
      <form class="pt-4 flex flex-col gap-3.5" onsubmit={saveUser}>
        <div>
          <label for="u-name" class="text-xs font-semibold block mb-1">Nama Lengkap</label>
          <input id="u-name" type="text" required bind:value={formName} class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm" />
        </div>
        {#if !editingUser}
          <div>
            <label for="u-email" class="text-xs font-semibold block mb-1">Email</label>
            <input id="u-email" type="email" required bind:value={formEmail} class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm" />
          </div>
          <div>
            <div class="flex items-center justify-between mb-1">
              <label for="u-pass" class="text-xs font-semibold">Kata Sandi (min. 8 karakter)</label>
              <button type="button" onclick={generatePassword} class="inline-flex items-center gap-1 text-[11px] font-semibold text-gold-accent hover:underline">
                <Sparkles class="w-3 h-3" /> Generate Strong Password
              </button>
            </div>
            <input id="u-pass" type="text" required minlength="8" bind:value={formPassword} class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm font-mono" />
          </div>
        {/if}
        <div>
          <label for="u-role" class="text-xs font-semibold block mb-1">Peran (Dynamic RBAC)</label>
          <select id="u-role" bind:value={formRoleId} class="w-full px-3.5 py-2 rounded-lg border border-light-outline-variant/80 bg-light-surface dark:bg-dark-surface-container text-sm">
            <option value="">-- Pilih Peran --</option>
            {#each roles as r (r.id)}
              <option value={String(r.id)}>{r.nama}</option>
            {/each}
          </select>
        </div>
        <footer class="pt-3 flex justify-end gap-2">
          <button type="button" onclick={() => (showModal = false)} class="px-4 py-2 rounded-lg border text-sm font-semibold">Batal</button>
          <button type="submit" class="px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-sm font-semibold">Simpan</button>
        </footer>
      </form>
    </dialog>
  </div>
{/if}

{#if resetResult}
  <div class="fixed inset-0 z-50 bg-light-primary/40 backdrop-blur-sm flex items-center justify-center p-4">
    <dialog open class="glass-dialog w-full max-w-md m-0 p-6">
      <h2 class="font-headline text-lg font-bold">Kata Sandi Sementara Baru</h2>
      <p class="text-xs text-light-on-surface-variant mt-1">Berikan kata sandi ini kepada <strong>{resetResult.email}</strong>:</p>
      <div class="mt-3 p-3 rounded-xl bg-light-surface-container font-mono text-base font-bold text-center select-all">
        {resetResult.password}
      </div>
      <div class="mt-4 flex justify-end">
        <button type="button" onclick={() => (resetResult = null)} class="px-4 py-2 rounded-lg bg-light-primary text-light-on-primary text-sm font-semibold">Tutup</button>
      </div>
    </dialog>
  </div>
{/if}

