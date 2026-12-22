<script lang="ts">
  import { enhance } from '$app/forms';
  import { Eye, EyeOff, Lock, Mail, LogIn, ShieldCheck } from 'lucide-svelte';
  import SigapLogo from '$lib/components/SigapLogo.svelte';

  let { data, form } = $props();
  let showPassword = $state(false);
  let submitting = $state(false);
</script>

<svelte:head>
  <title>Masuk ke Sistem — SIGAP — Sistem Gateway Alarm &amp; Pesan</title>
</svelte:head>

<div class="min-h-screen flex items-center justify-center p-6">
  <main class="w-full max-w-5xl rounded-2xl overflow-hidden shadow-2xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 grid grid-cols-1 lg:grid-cols-[45%_55%] min-h-[600px]">
    <!-- Panel Kiri: Identitas SIGAP -->
    <section aria-label="Identitas Sistem SIGAP" class="bg-gradient-to-b from-light-primary to-light-on-primary-container text-light-on-primary p-8 flex flex-col items-center justify-between text-center gap-8">
      <div class="w-full flex-1 flex flex-col items-center justify-center gap-6">
        <SigapLogo size="lg" />
        <div class="flex flex-col items-center gap-2">
          <h1 class="font-display text-4xl font-bold text-light-on-primary tracking-wider">SIGAP</h1>
          <p class="font-label text-xs font-semibold text-light-primary-container uppercase tracking-widest">
            SISTEM GATEWAY ALARM &amp; PESAN
          </p>
        </div>
        <div class="w-16 h-px bg-gold-accent/60"></div>
        <p class="text-xs text-light-primary-container/85 max-w-xs leading-relaxed">
          Layanan pengiriman pengingat otomatis &amp; notifikasi WhatsApp Multi-Session terpusat dengan Dynamic RBAC
        </p>
      </div>
      <div class="flex items-center gap-2 text-xs text-light-primary-container/70">
        <ShieldCheck class="w-4 h-4 text-gold-accent" />
        <span>Balai Pelatihan Hukum Batam • v1.2</span>
      </div>
    </section>

    <!-- Panel Kanan: Form Login -->
    <section class="bg-light-surface/95 dark:bg-dark-surface/95 backdrop-blur-xl p-8 sm:p-10 flex flex-col justify-center gap-6">
      <div class="flex flex-col gap-1.5">
        <span class="text-xs font-semibold text-light-secondary dark:text-dark-secondary uppercase tracking-widest">
          AUTENTIKASI PANEL
        </span>
        <h2 class="font-headline text-2xl font-bold text-light-primary dark:text-dark-primary">
          Masuk ke Sistem
        </h2>
        <p class="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Gunakan akun terdaftar untuk mengelola sesi WhatsApp, API Klien, dan antrean notifikasi.
        </p>
      </div>

      {#if data.expired}
        <div class="p-3.5 rounded-lg bg-amber-container border border-amber-status/30 text-on-amber-container text-sm">
          Sesi Anda telah berakhir atau hak akses diperbarui. Silakan masuk kembali.
        </div>
      {/if}

      {#if form?.error || data.oauthError}
        <div class="p-3.5 rounded-lg bg-light-error-container border border-light-error/30 text-light-on-error-container text-sm">
          {form?.error ?? data.oauthError}
        </div>
      {/if}

      <form
        method="POST"
        use:enhance={() => {
          submitting = true;
          return async ({ update }) => {
            await update();
            submitting = false;
          };
        }}
        class="flex flex-col gap-4"
      >
        <div class="flex flex-col gap-1.5">
          <label for="email" class="text-xs font-semibold text-light-primary dark:text-dark-on-surface">
            Alamat Email
          </label>
          <div class="relative">
            <Mail class="w-4 h-4 text-light-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="email"
              name="email"
              type="email"
              required
              value={form?.email ?? ''}
              placeholder="admin@wagateway.local"
              class="w-full pl-10 pr-4 py-2.5 rounded-lg bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant/80 dark:border-dark-outline-variant text-sm focus:outline-none focus:ring-2 focus:ring-gold-accent/50"
            />
          </div>
        </div>

        <div class="flex flex-col gap-1.5">
          <label for="password" class="text-xs font-semibold text-light-primary dark:text-dark-on-surface">
            Kata Sandi
          </label>
          <div class="relative">
            <Lock class="w-4 h-4 text-light-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              required
              placeholder="••••••••••••"
              class="w-full pl-10 pr-10 py-2.5 rounded-lg bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant/80 dark:border-dark-outline-variant text-sm focus:outline-none focus:ring-2 focus:ring-gold-accent/50"
            />
            <button
              type="button"
              onclick={() => (showPassword = !showPassword)}
              aria-label="Tampilkan kata sandi"
              class="absolute right-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant hover:text-light-primary"
            >
              {#if showPassword}
                <EyeOff class="w-4 h-4" />
              {:else}
                <Eye class="w-4 h-4" />
              {/if}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          class="mt-2 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-sm shadow-md hover:opacity-95 transition-opacity disabled:opacity-60"
        >
          <LogIn class="w-4 h-4" />
          <span>{submitting ? 'Memverifikasi...' : 'Masuk ke Panel SIGAP'}</span>
        </button>
      </form>

      {#if data.googleEnabled}
        <div class="relative flex items-center py-1">
          <div class="flex-grow border-t border-light-outline-variant/60"></div>
          <span class="px-3 text-xs text-light-on-surface-variant">atau</span>
          <div class="flex-grow border-t border-light-outline-variant/60"></div>
        </div>

        <a
          href="/login/google"
          class="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant/80 text-sm font-semibold text-light-primary dark:text-dark-on-surface hover:bg-light-surface-container transition-colors"
        >
          <span>Masuk dengan Google OAuth 2.0</span>
        </a>
      {/if}
    </section>
  </main>
</div>

