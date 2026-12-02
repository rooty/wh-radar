// Bindings и vars генерируются `npm run cf-typegen` в worker-configuration.d.ts.
// Здесь добавляем секреты (wrangler secret put ... / .dev.vars) и опциональные переопределения.
export interface WorkersAiBinding {
  run(model: any, inputs: any): Promise<any>;
}

export interface Env extends Omit<Cloudflare.Env, "APP_ORIGIN" | "AI" | "AI_MODEL"> {
  APP_ORIGIN?: string;
  AI?: WorkersAiBinding;
  AI_MODEL?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  SESSION_SECRET?: string;
  CRON_SECRET?: string;
  AI_API_BASE_URL?: string;
  AI_API_KEY?: string;
}
