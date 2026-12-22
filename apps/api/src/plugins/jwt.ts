import { jwt } from '@elysiajs/jwt';
import { appConfig } from '../config/app.ts';

export const jwtPlugin = jwt({
  name: 'jwt',
  secret: appConfig.jwtSecret,
  exp: appConfig.jwtExpiresIn
});

