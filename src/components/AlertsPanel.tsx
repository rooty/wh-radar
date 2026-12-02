import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Terminal,
  Trash2,
  Unlink,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ALERT_TYPES,
  ALERT_TYPE_LABELS,
  DEFAULT_ALERT_THRESHOLDS,
  type AlertRuleDTO,
  type AlertType,
} from "../../shared/alerts";
import { BOT_COMMANDS } from "../../shared/botCommands";
import { normalizeLang } from "../../shared/i18n";
import { convertTemp, convertWind, formatTemp, formatWind } from "../../shared/units";
import type { Units } from "../../shared/weather";
import type { SavedLocation } from "../types/preferences";

interface MeResponse {
  user: { id: string; timezone: string; units: Units; lang: string };
  telegram: {
    linked: boolean;
    username: string | null;
    blocked: boolean;
    botUsername: string;
  };
}

interface AlertsPanelProps {
  activeLocation: SavedLocation;
  units: Units;
}

function toDisplayThreshold(type: AlertType, metricVal: number | null, units: Units): number {
  const val = metricVal ?? DEFAULT_ALERT_THRESHOLDS[type] ?? 0;
  if (units === "imperial") {
    if (type === "temp_low" || type === "temp_high") return Math.round(convertTemp(val, "imperial"));
    if (type === "wind") return Math.round(convertWind(val, "imperial"));
  }
  return Math.round(val);
}

function toMetricThreshold(type: AlertType, displayVal: number, units: Units): number {
  if (units === "imperial") {
    if (type === "temp_low" || type === "temp_high") return ((displayVal - 32) * 5) / 9;
    if (type === "wind") return displayVal / 2.23694;
  }
  return displayVal;
}

export function AlertsPanel({ activeLocation, units }: AlertsPanelProps) {
  const { t, i18n } = useTranslation();
  const lang = normalizeLang(i18n.resolvedLanguage);
  const queryClient = useQueryClient();

  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const [testNotice, setTestNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  // Форма создания правила
  const [type, setType] = useState<AlertType>("precip");
  const [thresholdInput, setThresholdInput] = useState<string>(
    String(toDisplayThreshold("precip", DEFAULT_ALERT_THRESHOLDS.precip, units)),
  );
  const [leadHours, setLeadHours] = useState<number>(3);
  const [sendAt, setSendAt] = useState<string>("08:00");
  const [quietFrom, setQuietFrom] = useState<string>("23:00");
  const [quietTo, setQuietTo] = useState<string>("07:00");
  const [useQuietHours, setUseQuietHours] = useState<boolean>(false);
  const [isShared, setIsShared] = useState<boolean>(false);

  useEffect(() => {
    setThresholdInput(String(toDisplayThreshold(type, DEFAULT_ALERT_THRESHOLDS[type], units)));
  }, [type, units]);

  const meQuery = useQuery<MeResponse>({
    queryKey: ["me"],
    queryFn: async () => {
      const res = await fetch("/api/me");
      if (!res.ok) throw new Error("Failed to load profile");
      return (await res.json()) as MeResponse;
    },
  });

  const rulesQuery = useQuery<{ rules: AlertRuleDTO[] }>({
    queryKey: ["alerts"],
    queryFn: async () => {
      const res = await fetch("/api/alerts");
      if (!res.ok) throw new Error("Failed to load alerts");
      return (await res.json()) as { rules: AlertRuleDTO[] };
    },
  });

  const linkMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/telegram/link", { method: "POST" });
      if (!res.ok) throw new Error("Failed to generate link");
      return (await res.json()) as { url: string };
    },
    onSuccess: (data) => {
      setLinkUrl(data.url);
    },
  });

  const unlinkMutation = useMutation({
    mutationFn: async () => {
      await fetch("/api/telegram/link", { method: "DELETE" });
    },
    onSuccess: () => {
      setLinkUrl(null);
      void queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });

  const testMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/alerts/test", { method: "POST" });
      if (!res.ok) throw new Error("Test failed");
    },
    onSuccess: () => {
      setTestNotice({ ok: true, text: t("alerts.testSent") });
    },
    onError: () => {
      setTestNotice({ ok: false, text: t("alerts.testError") });
    },
  });

  const createRuleMutation = useMutation({
    mutationFn: async () => {
      const needsThreshold = type !== "storm" && type !== "daily_summary";
      const parsedNum = Number(thresholdInput);
      const metricThreshold =
        needsThreshold && Number.isFinite(parsedNum)
          ? toMetricThreshold(type, parsedNum, units)
          : null;

      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          location: {
            name: activeLocation.name,
            lat: activeLocation.lat,
            lon: activeLocation.lon,
          },
          type,
          threshold: metricThreshold,
          leadHours,
          sendAt: type === "daily_summary" ? sendAt : null,
          quietFrom: useQuietHours ? quietFrom : null,
          quietTo: useQuietHours ? quietTo : null,
          isShared,
        }),
      });
      if (!res.ok) throw new Error("Failed to create rule");
    },
    onSuccess: () => {
      setIsShared(false);
      void queryClient.invalidateQueries({ queryKey: ["alerts"] });
    },
  });

  const toggleRuleMutation = useMutation({
    mutationFn: async ({ id, enabled }: { id: number; enabled: boolean }) => {
      await fetch(`/api/alerts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["alerts"] });
    },
  });

  const deleteRuleMutation = useMutation({
    mutationFn: async (id: number) => {
      await fetch(`/api/alerts/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["alerts"] });
    },
  });

  const tg = meQuery.data?.telegram;
  const botUsername = tg?.botUsername || "wh_radar_bot";
  const rules = rulesQuery.data?.rules ?? [];
  const sharedRules = rules.filter((r) => r.isShared);
  const personalRules = rules.filter((r) => !r.isShared);

  const copyCommand = (cmd: string) => {
    const text = `/${cmd}`;
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedCmd(cmd);
    window.setTimeout(() => setCopiedCmd((prev) => (prev === cmd ? null : prev)), 1500);
  };

  const thresholdUnit =
    type === "precip"
      ? "%"
      : type === "pollen"
        ? t("pollen.unit")
        : type === "temp_low" || type === "temp_high"
          ? units === "imperial"
            ? "°F"
            : "°C"
          : type === "wind"
            ? units === "imperial"
              ? "mph"
              : lang === "en" || lang === "pl"
                ? "m/s"
                : "м/с"
            : "";

  const formatRuleSummary = (r: AlertRuleDTO): string => {
    const parts: string[] = [];
    if (r.type === "precip" && r.threshold !== null) {
      parts.push(`≥ ${Math.round(r.threshold)}%`);
    } else if (r.type === "pollen" && r.threshold !== null) {
      parts.push(`≥ ${Math.round(r.threshold)} ${t("pollen.unit")}`);
    } else if ((r.type === "temp_low" || r.type === "temp_high") && r.threshold !== null) {
      parts.push(`${r.type === "temp_low" ? "≤" : "≥"} ${formatTemp(r.threshold, units)}`);
    } else if (r.type === "wind" && r.threshold !== null) {
      parts.push(`≥ ${formatWind(r.threshold, units, lang)}`);
    }
    if (r.type === "daily_summary") {
      parts.push(r.sendAt ?? "08:00");
    } else {
      parts.push(t("alerts.leadBadge", { hours: r.leadHours }));
    }
    if (r.quietFrom && r.quietTo) {
      parts.push(t("alerts.quietBadge", { from: r.quietFrom, to: r.quietTo }));
    }
    return parts.join(" · ");
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Подключение Telegram и список команд */}
      <div className="flex flex-col gap-6 lg:col-span-5">
      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent)]/14 text-[var(--accent)]">
            <Send className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-lg font-semibold">{t("alerts.title")}</h2>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">{t("alerts.subtitle")}</p>
          </div>
        </div>

        <div className="mt-5 rounded-2xl bg-[var(--surface-muted)] p-4">
          {meQuery.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-[var(--ink-muted)]">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>…</span>
            </div>
          ) : tg?.linked ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {tg.username
                    ? t("alerts.connectedAs", { name: `@${tg.username}` })
                    : t("alerts.connectedAnon")}
                </span>
                <button
                  type="button"
                  onClick={() => unlinkMutation.mutate()}
                  disabled={unlinkMutation.isPending}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--ink-muted)] hover:bg-[var(--surface)] hover:text-rose-600"
                >
                  <Unlink className="h-3.5 w-3.5" />
                  {t("alerts.disconnect")}
                </button>
              </div>

              {tg.blocked && (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  {t("alerts.blockedHint")}
                </p>
              )}

              <button
                type="button"
                onClick={() => {
                  setTestNotice(null);
                  testMutation.mutate();
                }}
                disabled={testMutation.isPending}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium transition-colors hover:border-[var(--accent)] disabled:opacity-50"
              >
                {testMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Bell className="h-4 w-4" />
                )}
                {t("alerts.sendTest")}
              </button>

              {testNotice && (
                <p
                  className={`text-xs ${
                    testNotice.ok
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {testNotice.text}
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-[var(--ink-muted)]">{t("alerts.notConnected")}</p>

              {!linkUrl ? (
                <button
                  type="button"
                  onClick={() => linkMutation.mutate()}
                  disabled={linkMutation.isPending}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                  {linkMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  {t("alerts.connectBtn")}
                </button>
              ) : (
                <div className="flex flex-col gap-2">
                  <a
                    href={linkUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    <ExternalLink className="h-4 w-4" />
                    {t("alerts.openBot")}
                  </a>
                  <p className="text-xs text-[var(--ink-muted)]">{t("alerts.linkHint")}</p>
                  <button
                    type="button"
                    onClick={() => void meQuery.refetch()}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium hover:border-[var(--accent)]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${meQuery.isFetching ? "animate-spin" : ""}`} />
                    {t("alerts.checkStatus")}
                  </button>
                </div>
              )}

              <p className="border-t border-[var(--border)] pt-2.5 text-xs leading-relaxed text-[var(--ink-muted)]">
                {t("alerts.restoreHint")}{" "}
                <a
                  href={`https://t.me/${botUsername}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-[var(--accent)] hover:underline"
                >
                  @{botUsername}
                </a>
              </p>
            </div>
          )}
        </div>
      </section>

      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h3 className="text-base font-semibold">{t("alerts.commandsTitle")}</h3>
        </div>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          {t("alerts.commandsHint", { bot: botUsername })}
        </p>

        <ul className="mt-4 divide-y divide-[var(--border)]">
          {BOT_COMMANDS.map((item) => {
            const isCopied = copiedCmd === item.command;
            return (
              <li
                key={item.command}
                className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <code className="rounded-md bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--accent)]">
                    /{item.command}
                  </code>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    {item.descriptions[lang]}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copyCommand(item.command)}
                  title={`/${item.command}`}
                  aria-label={`/${item.command}`}
                  className="shrink-0 rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
                >
                  {isCopied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      </div>

      {/* Создание и список правил */}
      <section className="flex flex-col gap-6 lg:col-span-7">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createRuleMutation.mutate();
          }}
          className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs"
        >
          <h3 className="text-base font-semibold">
            {t("alerts.createTitle", { city: activeLocation.name })}
          </h3>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-muted)]">
              <span>{t("alerts.typeLabel")}</span>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as AlertType)}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              >
                {ALERT_TYPES.map((item) => (
                  <option key={item} value={item}>
                    {ALERT_TYPE_LABELS[item][lang]}
                  </option>
                ))}
              </select>
            </label>

            {type !== "storm" && type !== "daily_summary" && (
              <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-muted)]">
                <span>
                  {t("alerts.thresholdLabel")} ({thresholdUnit})
                </span>
                <input
                  type="number"
                  value={thresholdInput}
                  onChange={(e) => setThresholdInput(e.target.value)}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-sm tabular-nums text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
              </label>
            )}

            {type === "daily_summary" ? (
              <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-muted)]">
                <span>{t("alerts.sendAtLabel")}</span>
                <input
                  type="time"
                  value={sendAt}
                  onChange={(e) => setSendAt(e.target.value)}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-sm tabular-nums text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
              </label>
            ) : (
              <label className="flex flex-col gap-1 text-xs font-medium text-[var(--ink-muted)]">
                <span>{t("alerts.leadHoursLabel")}</span>
                <select
                  value={leadHours}
                  onChange={(e) => setLeadHours(Number(e.target.value))}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-sm tabular-nums text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                >
                  {[1, 2, 3, 6, 12, 24].map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {type !== "daily_summary" && (
            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-2 text-[var(--ink-muted)]">
                <input
                  type="checkbox"
                  checked={useQuietHours}
                  onChange={(e) => setUseQuietHours(e.target.checked)}
                  className="rounded border-[var(--border)] accent-[var(--accent)]"
                />
                <span>{t("alerts.quietLabel")}</span>
              </label>

              {useQuietHours && (
                <div className="flex items-center gap-1.5 tabular-nums">
                  <input
                    type="time"
                    value={quietFrom}
                    onChange={(e) => setQuietFrom(e.target.value)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1 text-xs"
                  />
                  <span>—</span>
                  <input
                    type="time"
                    value={quietTo}
                    onChange={(e) => setQuietTo(e.target.value)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1 text-xs"
                  />
                </div>
              )}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <label className="inline-flex items-center gap-2 text-[var(--ink-muted)]">
              <input
                type="checkbox"
                checked={isShared}
                onChange={(e) => setIsShared(e.target.checked)}
                className="rounded border-[var(--border)] accent-[var(--accent)]"
              />
              <span>{t("alerts.isSharedLabel")}</span>
            </label>

            <button
              type="submit"
              disabled={createRuleMutation.isPending}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--ink)] px-4 py-2 text-sm font-medium text-[var(--surface)] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {createRuleMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              {t("alerts.addRule")}
            </button>
          </div>
        </form>

        <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs">
          {rulesQuery.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-[var(--ink-muted)]">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>…</span>
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              <div>
                <h3 className="text-base font-semibold">{t("alerts.sharedTitle")}</h3>
                {sharedRules.length === 0 ? (
                  <p className="mt-2 text-sm text-[var(--ink-muted)]">{t("alerts.emptyShared")}</p>
                ) : (
                  <ul className="mt-3 divide-y divide-[var(--border)]">
                    {sharedRules.map((r) => (
                      <RuleRow
                        key={r.id}
                        rule={r}
                        lang={lang}
                        summary={formatRuleSummary(r)}
                        sharedLabel={t("alerts.sharedBadge")}
                        deleteLabel={t("alerts.deleteRule")}
                        onToggle={() =>
                          toggleRuleMutation.mutate({ id: r.id, enabled: !r.enabled })
                        }
                        onDelete={() => deleteRuleMutation.mutate(r.id)}
                      />
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-t border-[var(--border)] pt-5">
                <h3 className="text-base font-semibold">{t("alerts.personalTitle")}</h3>
                {personalRules.length === 0 ? (
                  <p className="mt-2 text-sm text-[var(--ink-muted)]">{t("alerts.emptyPersonal")}</p>
                ) : (
                  <ul className="mt-3 divide-y divide-[var(--border)]">
                    {personalRules.map((r) => (
                      <RuleRow
                        key={r.id}
                        rule={r}
                        lang={lang}
                        summary={formatRuleSummary(r)}
                        sharedLabel={t("alerts.sharedBadge")}
                        deleteLabel={t("alerts.deleteRule")}
                        onToggle={() =>
                          toggleRuleMutation.mutate({ id: r.id, enabled: !r.enabled })
                        }
                        onDelete={() => deleteRuleMutation.mutate(r.id)}
                      />
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function RuleRow({
  rule,
  lang,
  summary,
  sharedLabel,
  deleteLabel,
  onToggle,
  onDelete,
}: {
  rule: AlertRuleDTO;
  lang: ReturnType<typeof normalizeLang>;
  summary: string;
  sharedLabel: string;
  deleteLabel: string;
  onToggle: () => void;
  onDelete: () => void;
}) {
  return (
    <li className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-semibold">{rule.locationName}</span>
          <span className="rounded-md bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-medium text-[var(--ink-muted)]">
            {ALERT_TYPE_LABELS[rule.type][lang]}
          </span>
          {rule.isShared && (
            <span className="rounded-md bg-[var(--accent)]/14 px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
              {sharedLabel}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs tabular-nums text-[var(--ink-muted)]">{summary}</p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={rule.enabled}
          onClick={onToggle}
          className={`relative h-6 w-10 rounded-full transition-colors ${
            rule.enabled ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-700"
          }`}
        >
          <span
            className={`block h-4 w-4 rounded-full bg-white transition-transform ${
              rule.enabled ? "translate-x-5" : "translate-x-1"
            }`}
          />
        </button>

        {rule.isOwner && (
          <button
            type="button"
            onClick={onDelete}
            title={deleteLabel}
            aria-label={deleteLabel}
            className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-rose-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    </li>
  );
}
