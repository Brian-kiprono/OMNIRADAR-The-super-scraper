import dotenv from 'dotenv';
import path from 'path';
import crypto from 'crypto';

dotenv.config();

const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, process.env.DATA_DIR || 'data');

export interface AppConfig {
  appEnv: string;
  apiHost: string;
  apiPort: number;
  dataDir: string;
  dbPath: string;
  frontendOrigin: string;
  userAgent: string;
  authMode: 'single_user' | 'multi_user';
  secretKey: string;
  maxResponseBytes: number;
  requestTimeoutMs: number;
  maxConcurrentFetches: number;
  minIntervalMinutes: number;
  integrations: {
    telegramBotToken: string;
    telegramChatId: string;
    discordWebhookUrl: string;
    ntfyTopicUrl: string;
    slackWebhookUrl: string;
    smtpHost: string;
    smtpPort: number;
    smtpUsername: string;
    smtpPassword: string;
    emailFrom: string;
    geminiApiKey: string;
    aiProvider: string;
    aiApiKey: string;
    aiBaseUrl: string;
    aiModel: string;
    databaseUrl: string;
    redisUrl: string;
  };
}

const runtimeSecretFallback = crypto.randomBytes(32).toString('hex');

export function loadConfig(): AppConfig {
  const dbFilename = process.env.OMNIRADAR_DB_PATH || path.join(DATA_DIR, 'omniradar.db');
  return {
    appEnv: process.env.APP_ENV || process.env.NODE_ENV || 'development',
    apiHost: process.env.API_HOST || '0.0.0.0',
    apiPort: Number(process.env.API_PORT || process.env.PORT || 3000),
    dataDir: DATA_DIR,
    dbPath: path.resolve(ROOT_DIR, dbFilename),
    frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:3000',
    userAgent:
      process.env.OMNIRADAR_USER_AGENT ||
      'OMNIRADAR/1.0 (+https://github.com/omniradar/omniradar; local-first web intelligence)',
    authMode: process.env.OMNIRADAR_AUTH_MODE === 'multi_user' ? 'multi_user' : 'single_user',
    secretKey: process.env.SECRET_KEY || runtimeSecretFallback,
    maxResponseBytes: Number(process.env.MAX_RESPONSE_BYTES || 5 * 1024 * 1024),
    requestTimeoutMs: Number(process.env.REQUEST_TIMEOUT_MS || 15000),
    maxConcurrentFetches: Number(process.env.MAX_CONCURRENT_FETCHES || 3),
    minIntervalMinutes: Number(process.env.MIN_INTERVAL_MINUTES || 5),
    integrations: {
      telegramBotToken: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
      telegramChatId: (process.env.TELEGRAM_CHAT_ID || '').trim(),
      discordWebhookUrl: (process.env.DISCORD_WEBHOOK_URL || '').trim(),
      ntfyTopicUrl: (process.env.NTFY_TOPIC_URL || '').trim(),
      slackWebhookUrl: (process.env.SLACK_WEBHOOK_URL || '').trim(),
      smtpHost: (process.env.SMTP_HOST || '').trim(),
      smtpPort: Number(process.env.SMTP_PORT || 587),
      smtpUsername: (process.env.SMTP_USERNAME || '').trim(),
      smtpPassword: (process.env.SMTP_PASSWORD || '').trim(),
      emailFrom: (process.env.EMAIL_FROM || '').trim(),
      geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
      aiProvider: (process.env.AI_PROVIDER || '').trim().toLowerCase(),
      aiApiKey: (process.env.AI_API_KEY || '').trim(),
      aiBaseUrl: (process.env.AI_BASE_URL || '').trim(),
      aiModel: (process.env.AI_MODEL || '').trim(),
      databaseUrl: (process.env.DATABASE_URL || `sqlite:///${dbFilename}`).trim(),
      redisUrl: (process.env.REDIS_URL || '').trim(),
    },
  };
}

export const config = loadConfig();
