import crypto from 'crypto';
import net from 'net';
import { config } from '../config.ts';
import { getDb } from '../db/database.ts';
import { validateUrlSyntax } from '../security/ssrf.ts';
import { resolveAiRuntime } from './ai.ts';

export type NotificationProvider = 'in_app' | 'telegram' | 'discord' | 'ntfy' | 'slack' | 'email';

export interface IntegrationStatus {
  id: string;
  name: string;
  category: 'notification' | 'storage' | 'ai' | 'api';
  status: 'connected' | 'configured' | 'not_configured' | 'error' | 'disabled';
  description: string;
  requiredEnvVars: string[];
  details: string;
}

export interface NotificationPayload {
  sourceId?: number | null;
  taskId?: number | null;
  changeEventId?: number | null;
  moduleSlug: string;
  severity?: 'info' | 'warning' | 'alert';
  title: string;
  message: string;
  channels?: string[];
  dedupBasis?: string;
}

function getRuntimeSetting(key: string): Record<string, any> | null {
  try {
    const db = getDb();
    const row = db.prepare(`SELECT value_json FROM app_settings WHERE key = ?`).get(key) as
      | { value_json: string }
      | undefined;
    return row ? JSON.parse(row.value_json) : null;
  } catch {
    return null;
  }
}

export function getNotificationPreferences(): {
  enabled_channels: Record<NotificationProvider, boolean>;
  ntfy_topic_url: string;
  dedup_window_minutes: number;
} {
  const saved = getRuntimeSetting('notification_preferences');
  return {
    enabled_channels: {
      in_app: saved?.enabled_channels?.in_app ?? true,
      telegram: saved?.enabled_channels?.telegram ?? Boolean(config.integrations.telegramBotToken && config.integrations.telegramChatId),
      discord: saved?.enabled_channels?.discord ?? Boolean(config.integrations.discordWebhookUrl),
      ntfy: saved?.enabled_channels?.ntfy ?? Boolean(config.integrations.ntfyTopicUrl || saved?.ntfy_topic_url),
      slack: saved?.enabled_channels?.slack ?? Boolean(config.integrations.slackWebhookUrl),
      email: saved?.enabled_channels?.email ?? Boolean(config.integrations.smtpHost && config.integrations.emailFrom),
    },
    ntfy_topic_url: String(saved?.ntfy_topic_url || config.integrations.ntfyTopicUrl || ''),
    dedup_window_minutes: Number(saved?.dedup_window_minutes ?? 30),
  };
}

export function getIntegrationStatuses(): IntegrationStatus[] {
  const prefs = getNotificationPreferences();
  const hasTelegram = Boolean(config.integrations.telegramBotToken && config.integrations.telegramChatId);
  const hasDiscord = Boolean(config.integrations.discordWebhookUrl);
  const hasNtfy = Boolean(prefs.ntfy_topic_url);
  const hasSlack = Boolean(config.integrations.slackWebhookUrl);
  const hasSmtp = Boolean(
    config.integrations.smtpHost &&
      config.integrations.smtpUsername &&
      config.integrations.smtpPassword &&
      config.integrations.emailFrom
  );
  const hasPostgres = config.integrations.databaseUrl.startsWith('postgres');
  const hasRedis = Boolean(config.integrations.redisUrl);
  const aiRuntime = resolveAiRuntime();

  return [
    {
      id: 'in_app',
      name: 'In-App Notifications',
      category: 'notification',
      status: prefs.enabled_channels.in_app ? 'connected' : 'disabled',
      description: 'Local persistent notification center stored directly in SQLite. Zero credentials required.',
      requiredEnvVars: [],
      details: 'Active locally out of the box.',
    },
    {
      id: 'ntfy',
      name: 'ntfy.sh Push Alerts',
      category: 'notification',
      status: hasNtfy ? (prefs.enabled_channels.ntfy ? 'configured' : 'disabled') : 'not_configured',
      description: 'Free, open-source HTTP push notifications to desktop and mobile without paid accounts.',
      requiredEnvVars: ['NTFY_TOPIC_URL'],
      details: hasNtfy
        ? 'Topic URL configured. Use Test Delivery to verify connection.'
        : 'Set NTFY_TOPIC_URL in .env or enter a public ntfy.sh topic in Notification Settings.',
    },
    {
      id: 'telegram',
      name: 'Telegram Bot API',
      category: 'notification',
      status: hasTelegram ? (prefs.enabled_channels.telegram ? 'configured' : 'disabled') : 'not_configured',
      description: 'Send instant alerts to a Telegram chat or channel via your own BotFather token.',
      requiredEnvVars: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'],
      details: hasTelegram
        ? 'Bot token and chat ID detected in server environment.'
        : 'Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to your .env file.',
    },
    {
      id: 'discord',
      name: 'Discord Webhooks',
      category: 'notification',
      status: hasDiscord ? (prefs.enabled_channels.discord ? 'configured' : 'disabled') : 'not_configured',
      description: 'Deliver rich alert embeds to any Discord channel webhook.',
      requiredEnvVars: ['DISCORD_WEBHOOK_URL'],
      details: hasDiscord
        ? 'Webhook URL detected in server environment.'
        : 'Add DISCORD_WEBHOOK_URL to your .env file.',
    },
    {
      id: 'slack',
      name: 'Slack Incoming Webhook',
      category: 'notification',
      status: hasSlack ? (prefs.enabled_channels.slack ? 'configured' : 'disabled') : 'not_configured',
      description: 'Post monitoring discoveries and price drops to a Slack workspace channel.',
      requiredEnvVars: ['SLACK_WEBHOOK_URL'],
      details: hasSlack
        ? 'Slack webhook URL detected in server environment.'
        : 'Add SLACK_WEBHOOK_URL to your .env file.',
    },
    {
      id: 'email',
      name: 'Email (SMTP)',
      category: 'notification',
      status: hasSmtp ? (prefs.enabled_channels.email ? 'configured' : 'disabled') : 'not_configured',
      description: 'Send alert digests via your own SMTP relay (e.g. Gmail App Password, Postmark, or Resend SMTP).',
      requiredEnvVars: ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USERNAME', 'SMTP_PASSWORD', 'EMAIL_FROM'],
      details: hasSmtp
        ? `Configured for ${config.integrations.smtpHost}:${config.integrations.smtpPort}.`
        : 'Configure SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, and EMAIL_FROM in .env.',
    },
    {
      id: 'sqlite',
      name: 'Local SQLite Storage',
      category: 'storage',
      status: 'connected',
      description: 'Primary local-first persistent relational storage engine.',
      requiredEnvVars: ['OMNIRADAR_DB_PATH'],
      details: `Persisted at ${config.dbPath}`,
    },
    {
      id: 'postgresql',
      name: 'PostgreSQL / Supabase DB',
      category: 'storage',
      status: hasPostgres ? 'configured' : 'not_configured',
      description: 'Optional managed cloud PostgreSQL backend for the Python FastAPI production deployment.',
      requiredEnvVars: ['DATABASE_URL'],
      details: hasPostgres
        ? 'PostgreSQL connection string detected.'
        : 'Local SQLite active. Set DATABASE_URL=postgresql+psycopg://... when deploying to cloud.',
    },
    {
      id: 'redis',
      name: 'Redis Queue / Scheduler',
      category: 'storage',
      status: hasRedis ? 'configured' : 'not_configured',
      description: 'Optional distributed task queue for multi-worker cloud deployments.',
      requiredEnvVars: ['REDIS_URL'],
      details: hasRedis ? 'Redis URL configured.' : 'Not required for single-node local execution.',
    },
    {
      id: 'ai_provider',
      name: 'Universal AI Engine (Gemini / OpenAI / Anthropic / Local Ollama)',
      category: 'ai',
      status: aiRuntime.configured ? 'configured' : 'not_configured',
      description:
        'Connect any cloud or local LLM via server environment variables for AI Digest briefs, smart selector suggestions, and discovery synthesis.',
      requiredEnvVars: ['GEMINI_API_KEY (or AI_PROVIDER, AI_API_KEY, AI_BASE_URL, AI_MODEL)'],
      details: aiRuntime.configured
        ? `${aiRuntime.description} · Model: ${aiRuntime.model}`
        : aiRuntime.description,
    },
  ];
}

async function deliverToProvider(
  provider: NotificationProvider,
  title: string,
  message: string,
  prefs: ReturnType<typeof getNotificationPreferences>
): Promise<{ status: 'delivered' | 'skipped_unconfigured' | 'failed'; detail: string }> {
  if (provider === 'in_app') {
    return { status: 'delivered', detail: 'Stored in local notification center.' };
  }

  if (provider === 'telegram') {
    const token = config.integrations.telegramBotToken;
    const chatId = config.integrations.telegramChatId;
    if (!token || !chatId) {
      return {
        status: 'skipped_unconfigured',
        detail: 'Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID in environment.',
      };
    }
    try {
      const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: `${title}\n\n${message}`,
          disable_web_page_preview: true,
        }),
      });
      if (!res.ok) {
        return { status: 'failed', detail: `Telegram API returned HTTP ${res.status}` };
      }
      return { status: 'delivered', detail: 'Sent via Telegram Bot API.' };
    } catch (err) {
      return { status: 'failed', detail: err instanceof Error ? err.message : 'Telegram request failed' };
    }
  }

  if (provider === 'discord') {
    const webhookUrl = config.integrations.discordWebhookUrl;
    if (!webhookUrl) {
      return { status: 'skipped_unconfigured', detail: 'Missing DISCORD_WEBHOOK_URL in environment.' };
    }
    const syntax = validateUrlSyntax(webhookUrl);
    if (!syntax.valid || !syntax.hostname?.endsWith('discord.com')) {
      return { status: 'failed', detail: 'Invalid Discord webhook URL.' };
    }
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'OMNIRADAR',
          content: `**${title}**\n${message}`,
        }),
      });
      if (!res.ok) {
        return { status: 'failed', detail: `Discord webhook returned HTTP ${res.status}` };
      }
      return { status: 'delivered', detail: 'Sent to Discord webhook.' };
    } catch (err) {
      return { status: 'failed', detail: err instanceof Error ? err.message : 'Discord webhook failed' };
    }
  }

  if (provider === 'ntfy') {
    const topicUrl = prefs.ntfy_topic_url;
    if (!topicUrl) {
      return { status: 'skipped_unconfigured', detail: 'Missing NTFY_TOPIC_URL configuration.' };
    }
    const syntax = validateUrlSyntax(topicUrl);
    if (!syntax.valid || !syntax.normalizedUrl) {
      return { status: 'failed', detail: `Blocked ntfy URL: ${syntax.reason}` };
    }
    try {
      const res = await fetch(syntax.normalizedUrl, {
        method: 'POST',
        headers: { Title: title },
        body: message,
      });
      if (!res.ok) {
        return { status: 'failed', detail: `ntfy returned HTTP ${res.status}` };
      }
      return { status: 'delivered', detail: `Published to ${syntax.hostname}.` };
    } catch (err) {
      return { status: 'failed', detail: err instanceof Error ? err.message : 'ntfy publish failed' };
    }
  }

  if (provider === 'slack') {
    const webhookUrl = config.integrations.slackWebhookUrl;
    if (!webhookUrl) {
      return { status: 'skipped_unconfigured', detail: 'Missing SLACK_WEBHOOK_URL in environment.' };
    }
    const syntax = validateUrlSyntax(webhookUrl);
    if (!syntax.valid || !syntax.hostname?.endsWith('slack.com')) {
      return { status: 'failed', detail: 'Invalid Slack webhook URL.' };
    }
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: `*${title}*\n${message}` }),
      });
      if (!res.ok) {
        return { status: 'failed', detail: `Slack webhook returned HTTP ${res.status}` };
      }
      return { status: 'delivered', detail: 'Sent to Slack webhook.' };
    } catch (err) {
      return { status: 'failed', detail: err instanceof Error ? err.message : 'Slack request failed' };
    }
  }

  if (provider === 'email') {
    if (!config.integrations.smtpHost || !config.integrations.emailFrom) {
      return {
        status: 'skipped_unconfigured',
        detail: 'Missing SMTP_HOST or EMAIL_FROM in environment.',
      };
    }
    // Verify TCP reachability to SMTP host honestly without pretending delivery if auth isn't negotiated
    return new Promise((resolve) => {
      const socket = net.createConnection(
        { host: config.integrations.smtpHost, port: config.integrations.smtpPort, timeout: 4000 },
        () => {
          socket.destroy();
          resolve({
            status: 'skipped_unconfigured',
            detail:
              'SMTP host reachable; full SMTP STARTTLS mail delivery runs via the Python FastAPI backend (smtplib) or external relay.',
          });
        }
      );
      socket.on('error', (err) => {
        resolve({ status: 'failed', detail: `SMTP connection failed: ${err.message}` });
      });
      socket.on('timeout', () => {
        socket.destroy();
        resolve({ status: 'failed', detail: 'SMTP connection timed out.' });
      });
    });
  }

  return { status: 'skipped_unconfigured', detail: 'Unsupported provider.' };
}

export async function dispatchNotification(payload: NotificationPayload): Promise<{
  created: boolean;
  deduplicated: boolean;
  notificationId?: number;
}> {
  const db = getDb();
  const prefs = getNotificationPreferences();
  const now = new Date();
  const dedupKey = crypto
    .createHash('sha256')
    .update(`${payload.moduleSlug}::${payload.sourceId || 0}::${payload.dedupBasis || payload.title}`)
    .digest('hex');

  const cutoffIso = new Date(now.getTime() - prefs.dedup_window_minutes * 60 * 1000).toISOString();
  const recentDup = db
    .prepare(
      `SELECT id FROM notifications WHERE dedup_key = ? AND created_at >= ? LIMIT 1`
    )
    .get(dedupKey, cutoffIso) as { id: number } | undefined;

  if (recentDup) {
    return { created: false, deduplicated: true };
  }

  const insertResult = db
    .prepare(
      `INSERT INTO notifications (user_id, source_id, task_id, change_event_id, module_slug, severity, title, message, dedup_key, is_read, created_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .run(
      payload.sourceId ?? null,
      payload.taskId ?? null,
      payload.changeEventId ?? null,
      payload.moduleSlug,
      payload.severity || 'info',
      payload.title,
      payload.message,
      dedupKey,
      now.toISOString()
    );

  const notificationId = Number(insertResult.lastInsertRowid);
  const requestedChannels = (payload.channels && payload.channels.length > 0
    ? payload.channels
    : ['in_app']) as NotificationProvider[];

  const insertAttempt = db.prepare(
    `INSERT INTO notification_deliveries (notification_id, provider, status, response_detail, attempted_at)
     VALUES (?, ?, ?, ?, ?)`
  );

  for (const ch of requestedChannels) {
    if (!prefs.enabled_channels[ch] && ch !== 'in_app') {
      insertAttempt.run(
        notificationId,
        ch,
        'skipped_unconfigured',
        `Channel "${ch}" is disabled or not configured.`,
        now.toISOString()
      );
      continue;
    }
    const outcome = await deliverToProvider(ch, payload.title, payload.message, prefs);
    insertAttempt.run(notificationId, ch, outcome.status, outcome.detail, new Date().toISOString());
  }

  return { created: true, deduplicated: false, notificationId };
}

export async function testNotificationProvider(provider: NotificationProvider) {
  const prefs = getNotificationPreferences();
  return deliverToProvider(
    provider,
    'OMNIRADAR Verification Alert',
    `Test delivery executed at ${new Date().toISOString()} from your OMNIRADAR instance.`,
    prefs
  );
}
