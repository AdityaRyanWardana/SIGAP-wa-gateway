<script lang="ts">
  import { Check, Eye, EyeOff, UserPen } from 'lucide-svelte';
  import type { AuthUser } from '@wa-gateway/shared';
  import { toast } from '$lib/stores/toast.store.svelte.ts';

  interface Props {
    open: boolean;
    user: AuthUser;
    onclose: () => void;
    onupdated?: (name: string) => void;
  }

  let { open, user, onclose, onupdated }: Props = $props();

  let name = $state('');
  let newPassword = $state('');
  let showPassword = $state(false);
  let saving = $state(false);

  $effect(() => {
    if (open) {
      name = user.name;
      newPassword = '';
    }
  });

  async function handleSubmit(e: SubmitEvent) {
    e.preventDefault();
    saving = true;
    try {
      const res = await fetch('/api/update-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          ...(newPassword.trim() ? { newPassword: newPassword.trim() } : {})
        })
      });
      const json = (await res.json()) as { success: boolean; message?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.message ?? 'Gagal memperbarui profil');
      }
      toast.success('Profil pengguna berhasil diperbarui');
      onupdated?.(name);
      onclose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan profil');
    } finally {
      saving = false;
    }
  }
</script>

{#if open}
  <div class="fixed inset-0 z-50 bg-light-primary/35 backdrop-blur-sm flex items-center justify-center p-4">
    <dialog
      open
      aria-labelledby="profile-dialog-title"
      class="glass-dialog relative w-full max-w-md m-0 p-6"
    >
      <header class="flex items-center justify-between gap-4 pb-4 border-b border-light-outline-variant/50 dark:border-dark-outline-variant/50">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-md bg-gold-container/70 border border-gold-accent/30 flex items-center justify-center shrink-0">
            <UserPen class="w-4 h-4 text-gold-accent" />
          </div>
          <h2 id="profile-dialog-title" class="font-headline text-lg font-semibold text-light-primary dark:text-dark-primary">
            Ubah Profil Pengguna
          </h2>
        </div>
        <button
          type="button"
          onclick={onclose}
          class="px-3 py-1 rounded-full bg-light-surface-container/90 dark:bg-dark-surface-container border border-light-outline-variant/60 text-xs font-semibold text-light-on-surface-variant hover:text-light-primary"
        >
          × Tutup
        </button>
      </header>

      <form class="pt-4 flex flex-col gap-4" onsubmit={handleSubmit}>
        <div class="flex flex-col gap-1.5">
          <label for="input-nama-profil" class="text-xs font-semibold text-light-primary dark:text-dark-on-surface">
            Nama Lengkap
          </label>
          <input
            id="input-nama-profil"
            type="text"
            required
            bind:value={name}
            class="w-full px-3.5 py-2 rounded-md bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant/80 dark:border-dark-outline-variant text-sm"
          />
        </div>

        <div class="flex flex-col gap-1.5">
          <label for="input-email-profil" class="text-xs font-semibold text-light-primary dark:text-dark-on-surface">
            Email
          </label>
          <input
            id="input-email-profil"
            type="email"
            value={user.email}
            readonly
            class="w-full px-3.5 py-2 rounded-md bg-light-surface-container/80 dark:bg-dark-surface-container-low border border-light-outline-variant/60 text-sm text-light-on-surface-variant cursor-not-allowed"
          />
        </div>

        <div class="flex flex-col gap-1.5">
          <label for="input-sandi-baru" class="text-xs font-semibold text-light-primary dark:text-dark-on-surface">
            Kata Sandi Baru <span class="font-normal text-light-on-surface-variant">(Opsional, min. 8 karakter)</span>
          </label>
          <div class="relative">
            <input
              id="input-sandi-baru"
              type={showPassword ? 'text' : 'password'}
              placeholder="Kosongkan jika tidak ingin mengubah"
              bind:value={newPassword}
              class="w-full pl-3.5 pr-10 py-2 rounded-md bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant/80 dark:border-dark-outline-variant text-sm"
            />
            <button
              type="button"
              onclick={() => (showPassword = !showPassword)}
              class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-light-on-surface-variant hover:text-light-primary"
              aria-label="Tampilkan kata sandi"
            >
              {#if showPassword}
                <EyeOff class="w-4 h-4" />
              {:else}
                <Eye class="w-4 h-4" />
              {/if}
            </button>
          </div>
        </div>

        <footer class="pt-4 border-t border-light-outline-variant/50 flex items-center justify-end gap-2">
          <button
            type="button"
            onclick={onclose}
            class="px-4 py-2 rounded-md bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant/70 text-sm font-semibold text-light-primary dark:text-dark-on-surface"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold shadow-sm disabled:opacity-60"
          >
            <Check class="w-4 h-4" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Profil'}</span>
          </button>
        </footer>
      </form>
    </dialog>
  </div>
{/if}

