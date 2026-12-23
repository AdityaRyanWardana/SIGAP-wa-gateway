import { app } from './app.ts';
import { appConfig } from './config/app.ts';
import { logger } from './config/logger.ts';
import { waEngine } from './plugins/wa-engine.plugin.ts';
import { notificationWorker } from './workers/notification.worker.ts';

app.listen(appConfig.port, () => {
  logger.info(
    { port: appConfig.port, env: appConfig.nodeEnv, tz: appConfig.timezone },
    'SIGAP WA Gateway API berjalan'
  );

  // Pulihkan sesi WhatsApp tersimpan, aktifkan auto-patch scheduler, dan jalankan queue worker
  void waEngine.restoreActiveDevices();
  void waEngine.startAutoPatchScheduler();
  notificationWorker.start(2000);
});

let shuttingDown = false;
const shutdown = async (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Menerima sinyal shutdown, menghentikan worker dan scheduler secara halus...');
  try {
    waEngine.stopAutoPatchScheduler();
    await notificationWorker.stop(15_000);
    await app.stop();
  } catch (err) {
    logger.error({ err }, 'Kesalahan saat graceful shutdown');
  } finally {
    process.exit(0);
  }
};

process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
