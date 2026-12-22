<script lang="ts">
  import { onMount } from 'svelte';
  import { Moon, Sun } from 'lucide-svelte';
  import type { ColorMode, ThemePreset } from '@wa-gateway/shared';
  import { applyTheme, getSavedColorMode, getSavedTheme } from '$lib/theme/theme.ts';

  let preset = $state<ThemePreset>('serindit-gold');
  let mode = $state<ColorMode>('light');

  onMount(() => {
    preset = getSavedTheme();
    mode = getSavedColorMode();
    applyTheme(preset, mode);
  });

  function selectPreset(next: ThemePreset) {
    preset = next;
    applyTheme(preset, mode);
  }

  function toggleMode() {
    mode = mode === 'dark' ? 'light' : 'dark';
    applyTheme(preset, mode);
  }
</script>

<div class="hidden sm:inline-flex items-center bg-light-surface-container/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 rounded-full p-1 gap-1 shrink-0">
  <button
    type="button"
    onclick={() => selectPreset('serindit-gold')}
    class="px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors {preset === 'serindit-gold'
      ? 'bg-light-surface dark:bg-dark-surface-bright text-light-primary dark:text-dark-primary shadow-sm'
      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary'}"
  >
    Gold
  </button>
  <button
    type="button"
    onclick={() => selectPreset('serindit-glass')}
    class="px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors {preset === 'serindit-glass'
      ? 'bg-light-surface dark:bg-dark-surface-bright text-light-primary dark:text-dark-primary shadow-sm'
      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary'}"
  >
    Glass
  </button>
  <button
    type="button"
    onclick={() => selectPreset('safir')}
    class="px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors {preset === 'safir'
      ? 'bg-light-surface dark:bg-dark-surface-bright text-light-primary dark:text-dark-primary shadow-sm'
      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary'}"
  >
    Safir
  </button>
  <button
    type="button"
    onclick={toggleMode}
    aria-label="Ubah mode terang/gelap"
    class="p-1.5 rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface dark:hover:bg-dark-surface-bright transition-colors"
  >
    {#if mode === 'dark'}
      <Sun class="w-3.5 h-3.5 text-gold-accent" />
    {:else}
      <Moon class="w-3.5 h-3.5" />
    {/if}
  </button>
</div>

