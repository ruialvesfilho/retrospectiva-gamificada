import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

const fallbackJwtSecret = crypto.randomBytes(32).toString('hex');

export interface AppConfig {
  port: number;
  host: string;
  allowedDomain: string;
  devMockAuth: boolean;
  googleClientId: string;
  googleClientSecret: string;
  appUrl: string;
  jwtSecret: Uint8Array;
  databaseUrl: string;
}

const rawSecret = process.env.JWT_SECRET?.trim() || fallbackJwtSecret;

// Fase 2 (D5): em produção, DATABASE_URL é obrigatória — sem fallback silencioso
// para o banco de desenvolvimento. Fora de produção o fallback local é mantido.
if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL?.trim()) {
  throw new Error(
    'DATABASE_URL é obrigatória quando NODE_ENV=production. ' +
    'Configure a variável no arquivo de ambiente compartilhado da aplicação.',
  );
}

export const appConfig: AppConfig = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST?.trim() || (process.env.NODE_ENV === 'production' ? '127.0.0.1' : '0.0.0.0'),
  allowedDomain: process.env.ALLOWED_DOMAIN?.trim() || 'suaempresa.com.br',
  devMockAuth: process.env.DEV_MOCK_AUTH !== 'false',
  googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() || '',
  appUrl: process.env.APP_URL?.trim() || 'http://localhost:3000',
  jwtSecret: new TextEncoder().encode(rawSecret),
  databaseUrl:
    process.env.DATABASE_URL?.trim() ||
    'postgres://retro:retro_dev@localhost:5433/retrolabs_dev',
};
