<script lang="ts">
  import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-svelte';
  import { toast } from '$lib/stores/toast.store.svelte.ts';
</script>

{#if toast.items.length > 0}
  <div class="fixed top-20 right-4 z-[100] flex flex-col gap-2 max-w-sm w-full pointer-events-none">
    {#each toast.items as item (item.id)}
      <div
        role="status"
        class="pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-xl shadow-xl border backdrop-blur-xl text-sm font-medium transition-all
          {item.type === 'success'
            ? 'bg-emerald-container/95 border-emerald-status/40 text-on-emerald-container'
            : item.type === 'error'
              ? 'bg-light-error-container/95 border-light-error/40 text-light-on-error-container'
              : item.type === 'warning'
                ? 'bg-amber-container/95 border-amber-status/40 text-on-amber-container'
                : 'bg-light-surface/95 dark:bg-dark-surface-container/95 border-light-outline-variant/60 text-light-primary dark:text-dark-on-surface'}"
      >
        {#if item.type === 'success'}
          <CheckCircle2 class="w-4 h-4 shrink-0 mt-0.5 text-emerald-status" />
        {:else if item.type === 'error'}
          <XCircle class="w-4 h-4 shrink-0 mt-0.5 text-light-error" />
        {:else if item.type === 'warning'}
          <AlertTriangle class="w-4 h-4 shrink-0 mt-0.5 text-amber-status" />
        {:else}
          <Info class="w-4 h-4 shrink-0 mt-0.5" />
        {/if}
        <span class="flex-1 leading-snug">{item.message}</span>
        <button
          type="button"
          onclick={() => toast.dismiss(item.id)}
          class="opacity-70 hover:opacity-100 p-0.5"
          aria-label="Tutup notifikasi"
        >
          <X class="w-4 h-4" />
        </button>
      </div>
    {/each}
  </div>
{/if}

