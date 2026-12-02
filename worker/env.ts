// Bindings и vars генерируются `npm run cf-typegen` в worker-configuration.d.ts.
// Здесь добавляем секреты (wrangler secret put ... / .dev.vars).
export interface Env extends Omit<Cloudflare.Env, "APP_ORIGIN"> {
  APP_ORIGIN?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  SESSION_SECRET?: string;
  CRON_SECRET?: string;
}
