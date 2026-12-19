/**
 * What the inquiry AI needs from the app that runs it — the package reads no environment variable.
 * apps/web builds one `AiConfig` in src/lib/core-deps.ts. Values are read at call time, so an
 * implementation may use getters. Models, prompts and thresholds are not settings: they live in the code.
 */
export interface AiConfig {
  /** Anthropic key. Without one every model call throws, as each function documents. */
  anthropicApiKey:  string | undefined
  /** Auto-sends allowed per rolling 24 h; undefined = the default in auto-send-guards.ts. */
  autoSendDailyCap: number | undefined
}
