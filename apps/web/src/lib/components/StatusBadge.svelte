<script lang="ts">
  interface Props {
    status: string;
  }
  let { status }: Props = $props();

  const map: Record<string, { label: string; cls: string; dot: string }> = {
    connected: {
      label: 'Terhubung',
      cls: 'bg-emerald-container text-on-emerald-container border-emerald-status/30',
      dot: 'bg-emerald-status'
    },
    connecting: {
      label: 'Menyambungkan',
      cls: 'bg-amber-container text-on-amber-container border-amber-status/30',
      dot: 'bg-amber-status animate-pulse'
    },
    qr_ready: {
      label: 'Menunggu Scan QR',
      cls: 'bg-gold-container text-on-gold-container border-gold-accent/30',
      dot: 'bg-gold-accent animate-pulse'
    },
    disconnected: {
      label: 'Terputus',
      cls: 'bg-light-surface-container text-light-on-surface-variant border-light-outline-variant/60',
      dot: 'bg-light-outline'
    },
    banned: {
      label: 'Diblokir',
      cls: 'bg-light-error-container text-light-on-error-container border-light-error/30',
      dot: 'bg-light-error'
    },
    logged_out: {
      label: 'Logout',
      cls: 'bg-light-error-container text-light-on-error-container border-light-error/30',
      dot: 'bg-light-error'
    },
    sent: {
      label: 'Terkirim',
      cls: 'bg-emerald-container text-on-emerald-container border-emerald-status/30',
      dot: 'bg-emerald-status'
    },
    delivered: {
      label: 'Diterima',
      cls: 'bg-emerald-container text-on-emerald-container border-emerald-status/30',
      dot: 'bg-emerald-status'
    },
    read: {
      label: 'Dibaca',
      cls: 'bg-light-primary-container text-light-on-primary-container border-light-primary/25',
      dot: 'bg-light-primary'
    },
    queued: {
      label: 'Antrean',
      cls: 'bg-amber-container text-on-amber-container border-amber-status/30',
      dot: 'bg-amber-status'
    },
    processing: {
      label: 'Diproses',
      cls: 'bg-gold-container text-on-gold-container border-gold-accent/30',
      dot: 'bg-gold-accent animate-pulse'
    },
    failed: {
      label: 'Gagal',
      cls: 'bg-light-error-container text-light-on-error-container border-light-error/30',
      dot: 'bg-light-error'
    },
    cancelled: {
      label: 'Dibatalkan',
      cls: 'bg-light-surface-container text-light-on-surface-variant border-light-outline-variant/60',
      dot: 'bg-light-outline'
    }
  };

  let style = $derived(
    map[status] ?? {
      label: status,
      cls: 'bg-light-surface-container text-light-on-surface-variant border-light-outline-variant/60',
      dot: 'bg-light-outline'
    }
  );
</script>

<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border {style.cls}">
  <span class="w-1.5 h-1.5 rounded-full {style.dot}"></span>
  {style.label}
</span>

