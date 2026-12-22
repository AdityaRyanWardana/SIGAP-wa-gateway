import pino from 'pino';
import { appConfig } from './app.ts';

export const logger = pino({
  level: appConfig.isProduction ? 'info' : 'debug',
  timestamp: () =>
    `,"time":"${new Intl.DateTimeFormat('sv-SE', {
      timeZone: appConfig.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).format(new Date())}"`,
  ...(appConfig.isProduction
    ? {}
    : {
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            ignore: 'pid,hostname'
          }
        }
      })
});

