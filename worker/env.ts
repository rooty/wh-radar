// Bindings и vars генерируются `npm run cf-typegen` в worker-configuration.d.ts.
// Здесь добавляем секреты (wrangler secret put ... / .dev.vars).
export interface WorkersAiBinding {
  run(model: string, inputs: Record<string, unknown>): Promise<{ response?: string }>;
}

export interface Env extends Omit<Cloudflare.Env, "APP_ORIGIN"> {
  APP_ORIGIN?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  SESSION_SECRET?: string;
  CRON_SECRET?: string;
  AI?: WorkersAiBinding;
  AI_API_BASE_URL?: string;
  AI_API_KEY?: string;
  AI_MODEL?: string;
}
