<script lang="ts">
  import { page } from '$app/state';
  import { ChevronDown, LogOut, Menu, UserPen, X } from 'lucide-svelte';
  import { PERMISSIONS } from '@wa-gateway/shared';
  import SigapLogo from '$lib/components/SigapLogo.svelte';
  import ThemeSwitcher from '$lib/components/ThemeSwitcher.svelte';
  import ProfileModal from '$lib/components/ProfileModal.svelte';
  import { hasPermission } from '$lib/utils/rbac.ts';

  let { data, children } = $props();

  let userName = $state('');
  let aksesOpen = $state(false);
  let profileOpen = $state(false);
  let mobileOpen = $state(false);
  let profileModalOpen = $state(false);

  $effect(() => {
    userName = data.user.name;
  });

  let initials = $derived(
    (userName || data.user.name)
      .split(' ')
      .map((s) => s[0])
      .join('')
      .slice(0, 2)
      .toUpperCase()
  );

  let navItems = $derived(
    [
      { href: '/dashboard', label: 'Dashboard', perm: PERMISSIONS.DASHBOARD_VIEW },
      { href: '/devices', label: 'Sesi WhatsApp', perm: PERMISSIONS.DEVICE_VIEW },
      { href: '/antrean', label: 'Antrean & Anti-Ban', perm: PERMISSIONS.NOTIFIKASI_VIEW },
      { href: '/clients', label: 'API & Webhook', perm: PERMISSIONS.CLIENT_VIEW },
      { href: '/templates', label: 'Template Pesan', perm: PERMISSIONS.TEMPLATE_VIEW },
      { href: '/notifikasi/log', label: 'Log Pesan', perm: PERMISSIONS.NOTIFIKASI_VIEW }
    ].filter((item) => hasPermission(data.user, item.perm))
  );

  let canViewAkses = $derived(hasPermission(data.user, PERMISSIONS.AKSES_VIEW));

  function isActive(href: string) {
    return page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
  }

  function closeMenus() {
    aksesOpen = false;
    profileOpen = false;
  }
</script>

<svelte:window
  onclick={(e) => {
    const target = e.target as HTMLElement | null;
    if (!target?.closest('[data-dropdown]')) {
      closeMenus();
    }
  }}
/>

<div class="min-h-screen flex flex-col">
  <header class="sticky top-0 z-40 bg-light-surface/85 dark:bg-dark-surface/90 backdrop-blur-md border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60">
    <div class="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-2">
      <a href="/dashboard" class="flex items-center gap-2.5 shrink-0">
        <SigapLogo size="sm" />
        <div class="flex flex-col">
          <span class="font-title text-base font-bold text-light-primary dark:text-dark-primary tracking-tight leading-none">
            SIGAP
          </span>
          <span class="font-label text-[10px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase tracking-wider">
            Gateway Alarm
          </span>
        </div>
      </a>

      <!-- Navigasi Utama Desktop (FR-06a: Dynamic Permission Rendering) -->
      <nav aria-label="Navigasi Utama" class="hidden lg:flex items-center gap-1 shrink-0">
        {#each navItems as item (item.href)}
          <a
            href={item.href}
            aria-current={isActive(item.href) ? 'page' : undefined}
            class="py-5 px-2.5 text-xs font-semibold transition-colors shrink-0 border-b-2 {isActive(item.href)
              ? 'text-light-primary dark:text-dark-primary border-light-primary dark:border-dark-primary'
              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant border-transparent hover:text-light-primary dark:hover:text-dark-primary'}"
          >
            {item.label}
          </a>
        {/each}

        {#if canViewAkses}
          <div class="relative inline-block shrink-0" data-dropdown>
            <button
              type="button"
              onclick={() => {
                aksesOpen = !aksesOpen;
                profileOpen = false;
              }}
              class="inline-flex items-center gap-1 py-2 px-2.5 rounded-md text-xs font-semibold transition-colors {page.url.pathname.startsWith('/akses')
                ? 'text-light-primary dark:text-dark-primary bg-light-surface-container/70 dark:bg-dark-surface-container/70'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary hover:bg-light-surface-container/60'}"
            >
              <span>Akses</span>
              <ChevronDown class="w-3.5 h-3.5" />
            </button>
            {#if aksesOpen}
              <ul
                role="menu"
                class="absolute left-0 mt-1.5 w-48 bg-light-surface/95 dark:bg-dark-surface-container/95 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant/60 rounded-lg shadow-xl py-1 z-50"
              >
                <li>
                  <a
                    href="/akses/pengguna"
                    onclick={closeMenus}
                    class="block px-4 py-2 text-sm hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high"
                  >
                    Pengguna
                  </a>
                </li>
                <li>
                  <a
                    href="/akses/peran"
                    onclick={closeMenus}
                    class="block px-4 py-2 text-sm hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high"
                  >
                    Peran &amp; Akses
                  </a>
                </li>
                <li>
                  <a
                    href="/akses/daftar-akses"
                    onclick={closeMenus}
                    class="block px-4 py-2 text-sm hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high"
                  >
                    Daftar Akses
                  </a>
                </li>
              </ul>
            {/if}
          </div>
        {/if}
      </nav>

      <!-- Kanan: Theme Switcher + Profile -->
      <div class="flex items-center gap-2 shrink-0">
        <ThemeSwitcher />

        <div class="relative pl-2 border-l border-light-outline-variant/50 dark:border-dark-outline-variant/50 shrink-0" data-dropdown>
          <button
            type="button"
            onclick={() => {
              profileOpen = !profileOpen;
              aksesOpen = false;
            }}
            class="flex items-center gap-2 rounded-full pr-1.5 py-1 hover:bg-light-surface-container/60 dark:hover:bg-dark-surface-container/60 transition-colors"
          >
            <div class="w-8 h-8 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center border border-gold-accent/50 text-xs font-bold shrink-0">
              {initials}
            </div>
            <span class="text-xs font-semibold text-light-primary dark:text-dark-on-surface hidden md:inline max-w-[140px] truncate">
              {userName}
            </span>
            <ChevronDown class="w-3.5 h-3.5 text-light-on-surface-variant" />
          </button>

          {#if profileOpen}
            <div
              role="menu"
              class="absolute right-0 mt-2 w-64 bg-light-surface/95 dark:bg-dark-surface-container/95 backdrop-blur-xl border border-light-outline-variant/70 dark:border-dark-outline-variant/70 rounded-xl shadow-xl overflow-hidden z-50"
            >
              <div class="p-4 border-b border-light-outline-variant/50 bg-light-surface-container-low/70 dark:bg-dark-surface-container-low/70 flex flex-col gap-1">
                <span class="text-sm font-semibold text-light-primary dark:text-dark-on-surface">{userName}</span>
                <span class="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">{data.user.email}</span>
                <div class="pt-1.5">
                  <span class="inline-flex items-center px-2.5 py-0.5 rounded-full bg-gold-container/80 text-on-gold-container border border-gold-accent/30 text-[10px] font-bold uppercase">
                    {data.user.roleName ?? 'Tanpa Peran'}
                  </span>
                </div>
              </div>
              <ul class="py-1">
                <li>
                  <button
                    type="button"
                    onclick={() => {
                      profileOpen = false;
                      profileModalOpen = true;
                    }}
                    class="w-full px-4 py-2.5 flex items-center gap-2.5 text-left text-xs font-semibold text-light-primary dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high"
                  >
                    <UserPen class="w-4 h-4 text-light-on-surface-variant" />
                    <span>Ubah Profil</span>
                  </button>
                </li>
                <li class="border-t border-light-outline-variant/40 mt-1 pt-1">
                  <form method="POST" action="/logout">
                    <button
                      type="submit"
                      class="w-full px-4 py-2.5 flex items-center gap-2.5 text-left text-xs font-semibold text-light-error hover:bg-light-error-container/60"
                    >
                      <LogOut class="w-4 h-4" />
                      <span>Keluar (Logout)</span>
                    </button>
                  </form>
                </li>
              </ul>
            </div>
          {/if}
        </div>

        <button
          type="button"
          onclick={() => (mobileOpen = !mobileOpen)}
          class="lg:hidden p-2 rounded-md text-light-primary dark:text-dark-on-surface hover:bg-light-surface-container"
          aria-label="Menu navigasi"
        >
          {#if mobileOpen}
            <X class="w-5 h-5" />
          {:else}
            <Menu class="w-5 h-5" />
          {/if}
        </button>
      </div>
    </div>

    {#if mobileOpen}
      <div class="lg:hidden border-t border-light-outline-variant/50 bg-light-surface/95 dark:bg-dark-surface/95 px-4 py-3 flex flex-col gap-1">
        {#each navItems as item (item.href)}
          <a
            href={item.href}
            onclick={() => (mobileOpen = false)}
            class="px-3 py-2 rounded-md text-sm font-semibold {isActive(item.href)
              ? 'bg-light-primary/10 text-light-primary dark:text-dark-primary'
              : 'text-light-on-surface-variant'}"
          >
            {item.label}
          </a>
        {/each}
        {#if canViewAkses}
          <div class="pt-2 mt-1 border-t border-light-outline-variant/40 flex flex-col gap-1">
            <span class="px-3 text-[11px] font-bold uppercase text-light-on-surface-variant">Akses</span>
            <a href="/akses/pengguna" onclick={() => (mobileOpen = false)} class="px-3 py-2 rounded-md text-sm">Pengguna</a>
            <a href="/akses/peran" onclick={() => (mobileOpen = false)} class="px-3 py-2 rounded-md text-sm">Peran &amp; Akses</a>
            <a href="/akses/daftar-akses" onclick={() => (mobileOpen = false)} class="px-3 py-2 rounded-md text-sm">Daftar Akses</a>
          </div>
        {/if}
      </div>
    {/if}
  </header>

  <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
    {@render children()}
  </main>
</div>

<ProfileModal
  open={profileModalOpen}
  user={data.user}
  onclose={() => (profileModalOpen = false)}
  onupdated={(nextName) => (userName = nextName)}
/>

