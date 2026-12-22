import type {
  DeviceStatus,
  MessagePriority,
  MessageStatus,
  MessageType,
  WebhookEvent
} from '../constants/index.ts';

export interface WaDevice {
  id: string;
  nama: string;
  nomorWa: string | null;
  sessionKey: string;
  status: DeviceStatus;
  delayMinMs: number;
  delayMaxMs: number;
  maxPerMinute: number;
  isActive: boolean;
  lastConnectedAt: string | null;
  createdById: string | null;
  qrCode?: string | null;
  pairingCode?: string | null;
  queuedCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ApiClient {
  id: string;
  nama: string;
  deskripsi: string | null;
  apiKeyPrefix: string;
  defaultDeviceId: string | null;
  defaultDeviceName?: string | null;
  rateLimitPerMinute: number;
  allowedIps: string | null;
  isActive: boolean;
  lastUsedAt: string | null;
  webhooks?: WebhookConfig[];
  createdAt: string;
  updatedAt: string;
}

export interface ApiClientWithSecret extends ApiClient {
  apiKeyPlaintext: string;
}

export interface WebhookConfig {
  id: string;
  apiClientId: string;
  url: string;
  events: WebhookEvent[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MessageTemplate {
  id: string;
  kode: string;
  nama: string;
  isiPesan: string;
  variabel: string[];
  isActive: boolean;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MessageLog {
  id: string;
  messageId: string;
  status: MessageStatus;
  detail: string | null;
  createdAt: string;
}

export interface WebhookDeliveryLog {
  id: string;
  webhookConfigId: string;
  messageId: string | null;
  event: string;
  payload: Record<string, unknown>;
  httpStatus: number | null;
  responseBody: string | null;
  attempt: number;
  deliveredAt: string | null;
  createdAt: string;
}

export interface NotificationMessage {
  id: string;
  deviceId: string;
  deviceName?: string;
  apiClientId: string | null;
  apiClientName?: string | null;
  templateId: string | null;
  templateCode?: string | null;
  recipientPhone: string;
  messageType: MessageType;
  content: string;
  mediaUrl: string | null;
  mediaFilename: string | null;
  status: MessageStatus;
  priority: MessagePriority;
  retryCount: number;
  maxRetries: number;
  scheduledAt: string | null;
  nextRetryAt: string | null;
  sentAt: string | null;
  waMessageId: string | null;
  lastError: string | null;
  externalRefId: string | null;
  logs?: MessageLog[];
  webhookDeliveries?: WebhookDeliveryLog[];
  createdAt: string;
  updatedAt: string;
}

export interface SendNotificationPayload {
  deviceId?: string;
  to: string;
  message?: string;
  templateCode?: string;
  variables?: Record<string, string | number>;
  messageType?: MessageType;
  mediaUrl?: string;
  mediaBase64?: string;
  mediaFilename?: string;
  priority?: MessagePriority;
  scheduledAt?: string;
  externalRefId?: string;
}

export interface BulkSendPayload {
  deviceId?: string;
  recipients: Array<{
    to: string;
    variables?: Record<string, string | number>;
    externalRefId?: string;
  }>;
  message?: string;
  templateCode?: string;
  priority?: MessagePriority;
  scheduledAt?: string;
}

export interface SendNotificationResult {
  messageId: string;
  status: MessageStatus;
  recipientPhone: string;
  scheduledAt: string;
}

export interface BaileysEngineStatus {
  currentVersion: string;
  latestVersion: string;
  waWebVersion: string;
  updateAvailable: boolean;
  lastCheckedAt: string;
  lastCheckError?: string | null;
  autoPatchEnabled: boolean;
  updating: boolean;
  activeSessions: number;
}

export type HealthLevel = 'ok' | 'degraded' | 'down';

export interface DeviceHealth {
  deviceId: string;
  nama: string;
  nomorWa: string | null;
  status: DeviceStatus;
  isActive: boolean;
  lastConnectedAt: string | null;
  lastDisconnectAt: string | null;
  lastDisconnectReason: string | null;
  reconnectAttempts: number;
  queuedCount: number;
  processing: boolean;
  sentLastMinute: number;
  maxPerMinute: number;
  lastSentAt: string | null;
  lastError: string | null;
}

export interface EngineHealth {
  level: HealthLevel;
  connectedSessions: number;
  activeDevices: number;
  updating: boolean;
  baileys: BaileysEngineStatus;
}

export interface WorkerHealth {
  level: HealthLevel;
  running: boolean;
  paused: boolean;
  pausedBy: string | null;
  pausedAt: string | null;
  lastTickAt: string | null;
  lastTickDurationMs: number | null;
  inFlight: number;
  queuedTotal: number;
  processingTotal: number;
  oldestQueuedAt: string | null;
}

export interface DatabaseHealth {
  level: HealthLevel;
  latencyMs: number | null;
  error: string | null;
}

export interface HealthAlert {
  level: 'warning' | 'critical';
  code: string;
  message: string;
  deviceId?: string;
}

export interface SystemHealth {
  overall: HealthLevel;
  checkedAt: string;
  uptimeSec: number;
  engine: EngineHealth;
  devices: DeviceHealth[];
  worker: WorkerHealth;
  database: DatabaseHealth;
  alerts: HealthAlert[];
}

export interface DashboardSummary {
  devices: {
    total: number;
    connected: number;
    connecting: number;
    disconnected: number;
    items: WaDevice[];
  };
  kpi: {
    totalToday: number;
    sentToday: number;
    queuedNow: number;
    failedToday: number;
    successRate: number;
  };
  hourlyTraffic: Array<{
    hour: string;
    sent: number;
    failed: number;
  }>;
  recentActivities: NotificationMessage[];
  baileys: BaileysEngineStatus;
  services: {
    waEngine: HealthLevel;
    queueWorker: 'online' | 'paused' | 'stalled';
    database: 'online' | 'degraded' | 'offline';
  };
  health?: SystemHealth;
}

