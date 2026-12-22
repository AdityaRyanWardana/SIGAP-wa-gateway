<script lang="ts">
  interface Props {
    size?: 'sm' | 'lg';
  }
  let { size = 'sm' }: Props = $props();
</script>

{#if size === 'lg'}
  <div class="w-20 h-20 rounded-xl bg-light-on-primary/10 border border-gold-accent/50 shadow-lg flex items-center justify-center">
    <svg viewBox="0 0 48 48" class="w-11 h-11" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="Emblem SIGAP">
      <path d="M10 16C7.5 19.5 7.5 24.5 10 28" stroke="#D4A017" stroke-width="2.2" stroke-linecap="round"></path>
      <path d="M38 16C40.5 19.5 40.5 24.5 38 28" stroke="#D4A017" stroke-width="2.2" stroke-linecap="round"></path>
      <path d="M24 10C18.5 10 15 14 15 19.5V26L12.5 29.5C12 30.2 12.5 31 13.3 31H34.7C35.5 31 36 30.2 35.5 29.5L33 26V19.5C33 14 29.5 10 24 10Z" stroke="#D4A017" stroke-width="2.4" stroke-linejoin="round"></path>
      <path d="M21 34C21.5 35.7 22.6 37 24 37C25.4 37 26.5 35.7 27 34" stroke="#D4A017" stroke-width="2.4" stroke-linecap="round"></path>
    </svg>
  </div>
{:else}
  <div class="w-9 h-9 rounded-md bg-light-primary dark:bg-dark-primary flex items-center justify-center shadow-sm border border-gold-accent/40 shrink-0">
    <svg viewBox="0 0 48 48" class="w-5 h-5" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M10 16C7.5 19.5 7.5 24.5 10 28" stroke="#D4A017" stroke-width="2.5" stroke-linecap="round"></path>
      <path d="M38 16C40.5 19.5 40.5 24.5 38 28" stroke="#D4A017" stroke-width="2.5" stroke-linecap="round"></path>
      <path d="M24 10C18.5 10 15 14 15 19.5V26L12.5 29.5C12 30.2 12.5 31 13.3 31H34.7C35.5 31 36 30.2 35.5 29.5L33 26V19.5C33 14 29.5 10 24 10Z" stroke="#D4A017" stroke-width="2.6" stroke-linejoin="round"></path>
      <path d="M21 34C21.5 35.7 22.6 37 24 37C25.4 37 26.5 35.7 27 34" stroke="#D4A017" stroke-width="2.6" stroke-linecap="round"></path>
    </svg>
  </div>
{/if}

