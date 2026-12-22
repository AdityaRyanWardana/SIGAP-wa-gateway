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

