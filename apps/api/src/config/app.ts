export const appConfig = {
  port: Number(process.env.PORT ?? 3000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProduction: process.env.NODE_ENV === 'production',
  databaseUrl: process.env.DATABASE_URL ?? 'mysql://user:password@localhost:3306/wa_gateway_db',
  adminEmail: (process.env.ADMIN_EMAIL ?? 'admin@wagateway.local').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD ?? 'GantiPasswordKuat123!',
  jwtSecret: process.env.JWT_SECRET ?? 'dev_jwt_secret_minimum_32_characters_change_in_prod',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  bcryptSaltRounds: Number(process.env.BCRYPT_SALT_ROUNDS ?? 10),
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
  googleRedirectUri: process.env.GOOGLE_REDIRECT_URI ?? 'http://localhost:4173/login/google/callback',
  timezone: process.env.TZ ?? 'Asia/Jakarta'
} as const;

