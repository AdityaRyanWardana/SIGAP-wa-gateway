export const ERROR_CODES = {
  // Auth & RBAC
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  ACCOUNT_INACTIVE: 'ACCOUNT_INACTIVE',
  SESSION_INVALIDATED: 'SESSION_INVALIDATED',
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
  CSRF_INVALID: 'CSRF_INVALID',
  GOOGLE_EMAIL_NOT_REGISTERED: 'GOOGLE_EMAIL_NOT_REGISTERED',
  SUPER_ADMIN_PROTECTED: 'SUPER_ADMIN_PROTECTED',
  ROLE_IN_USE: 'ROLE_IN_USE',

  // Validation & Common
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  INTERNAL_ERROR: 'INTERNAL_ERROR',

  // WA Gateway specific
  INVALID_PHONE_NUMBER: 'INVALID_PHONE_NUMBER',
  INVALID_API_KEY: 'INVALID_API_KEY',
  IP_NOT_ALLOWED: 'IP_NOT_ALLOWED',
  DEVICE_NOT_FOUND: 'DEVICE_NOT_FOUND',
  DEVICE_NOT_CONNECTED: 'DEVICE_NOT_CONNECTED',
  DEVICE_HAS_HISTORY: 'DEVICE_HAS_HISTORY',
  TEMPLATE_NOT_FOUND: 'TEMPLATE_NOT_FOUND',
  TEMPLATE_HAS_HISTORY: 'TEMPLATE_HAS_HISTORY',
  MEDIA_TOO_LARGE: 'MEDIA_TOO_LARGE',
  BULK_LIMIT_EXCEEDED: 'BULK_LIMIT_EXCEEDED',
  MESSAGE_NOT_CANCELLABLE: 'MESSAGE_NOT_CANCELLABLE',
  MESSAGE_NOT_RETRYABLE: 'MESSAGE_NOT_RETRYABLE',
  BAILEYS_UPDATE_FAILED: 'BAILEYS_UPDATE_FAILED'
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export const PERMISSIONS = {
  DASHBOARD_VIEW: 'dashboard:view',
  AKSES_VIEW: 'akses:view',
  AKSES_USER_MANAGE: 'akses:user-manage',
  AKSES_ROLE_MANAGE: 'akses:role-manage',
  DEVICE_VIEW: 'device:view',
  DEVICE_MANAGE: 'device:manage',
  DEVICE_TEST_SEND: 'device:test-send',
  DEVICE_ENGINE_UPDATE: 'device:engine-update',
  CLIENT_VIEW: 'client:view',
  CLIENT_MANAGE: 'client:manage',
  CLIENT_ROTATE_KEY: 'client:rotate-key',
  TEMPLATE_VIEW: 'template:view',
  TEMPLATE_MANAGE: 'template:manage',
  NOTIFIKASI_VIEW: 'notifikasi:view',
  NOTIFIKASI_MANAGE: 'notifikasi:manage',
  NOTIFIKASI_EXPORT: 'notifikasi:export'
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export interface PermissionCatalogItem {
  kode: PermissionCode;
  nama: string;
  grup: string;
  deskripsi: string;
}

export const PERMISSION_CATALOG: PermissionCatalogItem[] = [
  {
    kode: PERMISSIONS.DASHBOARD_VIEW,
    nama: 'Lihat Dashboard',
    grup: 'Dashboard',
    deskripsi: 'Melihat ringkasan metrik pengiriman & status perangkat'
  },
  {
    kode: PERMISSIONS.AKSES_VIEW,
    nama: 'Lihat Pengguna & Akses',
    grup: 'Pengguna & Akses',
    deskripsi: 'Melihat daftar pengguna, peran, dan katalog akses'
  },
  {
    kode: PERMISSIONS.AKSES_USER_MANAGE,
    nama: 'Kelola Pengguna',
    grup: 'Pengguna & Akses',
    deskripsi: 'Tambah, edit, nonaktifkan, dan reset password pengguna'
  },
  {
    kode: PERMISSIONS.AKSES_ROLE_MANAGE,
    nama: 'Kelola Peran & Akses',
    grup: 'Pengguna & Akses',
    deskripsi: 'Tambah, edit, hapus peran dinamis & atur Permission Matrix'
  },
  {
    kode: PERMISSIONS.DEVICE_VIEW,
    nama: 'Lihat Perangkat WA',
    grup: 'Perangkat WA',
    deskripsi: 'Melihat daftar, status koneksi WaDevice, dan versi engine Baileys aktif'
  },
  {
    kode: PERMISSIONS.DEVICE_MANAGE,
    nama: 'Kelola Perangkat WA',
    grup: 'Perangkat WA',
    deskripsi: 'Tambah/edit WaDevice, scan QR, reconnect, disconnect'
  },
  {
    kode: PERMISSIONS.DEVICE_TEST_SEND,
    nama: 'Uji Kirim Pesan',
    grup: 'Perangkat WA',
    deskripsi: 'Melakukan uji coba kirim pesan langsung dari Web Panel'
  },
  {
    kode: PERMISSIONS.DEVICE_ENGINE_UPDATE,
    nama: 'Update Engine Baileys',
    grup: 'Perangkat WA',
    deskripsi: 'Mengecek ketersediaan update dan menjalankan pembaruan versi engine Baileys / protokol WA Web'
  },
  {
    kode: PERMISSIONS.CLIENT_VIEW,
    nama: 'Lihat Aplikasi Klien',
    grup: 'Aplikasi Klien',
    deskripsi: 'Melihat daftar ApiClient dan konfigurasi webhook'
  },
  {
    kode: PERMISSIONS.CLIENT_MANAGE,
    nama: 'Kelola Aplikasi Klien',
    grup: 'Aplikasi Klien',
    deskripsi: 'Tambah/edit/nonaktifkan klien dan konfigurasi webhook'
  },
  {
    kode: PERMISSIONS.CLIENT_ROTATE_KEY,
    nama: 'Rotate API Key',
    grup: 'Aplikasi Klien',
    deskripsi: 'Membuat ulang (regenerate/rotate) API Key klien'
  },
  {
    kode: PERMISSIONS.TEMPLATE_VIEW,
    nama: 'Lihat Template Pesan',
    grup: 'Template Pesan',
    deskripsi: 'Melihat daftar dan pratinjau MessageTemplate'
  },
  {
    kode: PERMISSIONS.TEMPLATE_MANAGE,
    nama: 'Kelola Template Pesan',
    grup: 'Template Pesan',
    deskripsi: 'Tambah, edit, dan nonaktifkan MessageTemplate'
  },
  {
    kode: PERMISSIONS.NOTIFIKASI_VIEW,
    nama: 'Lihat Notifikasi & Log',
    grup: 'Notifikasi & Log',
    deskripsi: 'Melihat antrean internal, log pengiriman, dan detail error'
  },
  {
    kode: PERMISSIONS.NOTIFIKASI_MANAGE,
    nama: 'Kelola Antrean & Retry',
    grup: 'Notifikasi & Log',
    deskripsi: 'Melakukan Retry pesan gagal dan Cancel pesan antrean'
  },
  {
    kode: PERMISSIONS.NOTIFIKASI_EXPORT,
    nama: 'Ekspor Laporan Log',
    grup: 'Notifikasi & Log',
    deskripsi: 'Mengekspor laporan log pengiriman ke CSV/Excel'
  }
];

export const DEVICE_STATUSES = [
  'disconnected',
  'qr_ready',
  'connecting',
  'connected',
  'banned',
  'logged_out'
] as const;

export type DeviceStatus = (typeof DEVICE_STATUSES)[number];

export const MESSAGE_STATUSES = [
  'queued',
  'processing',
  'sent',
  'delivered',
  'read',
  'failed',
  'cancelled'
] as const;

export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export const MESSAGE_TYPES = ['text', 'image', 'document'] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

export const MESSAGE_PRIORITIES = ['normal', 'high'] as const;
export type MessagePriority = (typeof MESSAGE_PRIORITIES)[number];

export const WEBHOOK_EVENTS = [
  'message.sent',
  'message.delivered',
  'message.read',
  'message.failed',
  'device.connected',
  'device.disconnected'
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export const SUPER_ADMIN_ROLE_NAME = 'Administrator Utama';

export const THEME_PRESETS = ['serindit-gold', 'serindit-glass', 'safir'] as const;
export type ThemePreset = (typeof THEME_PRESETS)[number];

export const COLOR_MODES = ['light', 'dark'] as const;
export type ColorMode = (typeof COLOR_MODES)[number];

export const HEALTH_THRESHOLDS = {
  WORKER_DEGRADED_TICK_MS: 10_000,
  WORKER_DOWN_TICK_MS: 30_000,
  QUEUE_BACKLOG_MS: 15 * 60_000,
  DB_SLOW_MS: 200,
  DEVICE_CONNECTING_STUCK_MS: 2 * 60_000,
  DEVICE_RECONNECT_WARN_ATTEMPTS: 3
} as const;

