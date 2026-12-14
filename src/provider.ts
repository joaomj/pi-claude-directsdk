/** Register an empty catalog; refresh only after Pi allows network work. */
import type {
  Api, AssistantMessageEventStream, Model, SimpleStreamOptions, TranscriptContext,
} from "@earendil-works/pi-ai/compat";
import type { Provider } from "@earendil-works/pi-ai";
import { PROVIDER_ID } from "./models.js";
import { lazyStream } from "./lazy-stream.js";
import { logTransportEvent } from "./sdk/log.js";

export { PROVIDER_ID };

export function createDirectSdkProvider(report: (message: string) => void): Provider {
  let models: Model<Api>[] = [];
  let refreshedAt = 0;
  return {
    id: PROVIDER_ID,
    name: "Claude DirectSDK",
    baseUrl: "process://claude-directsdk",
    auth: {
      apiKey: {
        name: "Claude CLI authentication",
        resolve: async () => ({ auth: { apiKey: "[REDACTED]" }, source: "Claude CLI" }),
      },
    },
    getModels: () => models,
    async refreshModels(context) {
      // This path must not import discovery, run a child, or contact the web.
      if (context.signal.aborted) return;
      if (!context.allowNetwork) {
        if (!models.length && context.stored?.checkedAt) {
          await context.publish({ update: () => {
            // pi-ai 1.x stores models of every type; this provider only lists chat models.
            // Snapshots from earlier releases carry a prompt cache lifetime, which
            // would let Pi warm a cache this transport cannot refresh.
            models = context.stored!.models
              .filter((model): model is Model<Api> => !("type" in model) || model.type === "chat")
              .map(({ promptCache: _, ...model }) => ({ ...model, name: `${model.name} (last verified snapshot)` }));
            refreshedAt = context.stored!.checkedAt!;
          } });
        }
        return;
      }
      if (!context.force && Date.now() - refreshedAt < 15 * 60_000) return;
      const deadline = AbortSignal.timeout(12_000);
      const signal = AbortSignal.any([context.signal, deadline]);
      let stage = "Claude Code model discovery";
      try {
        const [{ discoverModels }, { loadWebCatalog }] = await Promise.all([
          import("./discovery.js"), import("./web-catalog.js"),
        ]);
        const picker = await discoverModels(signal);
        stage = "Anthropic model documentation";
        const result = await loadWebCatalog(picker, signal);
        signal.throwIfAborted();
        const excluded = result.warnings.join("\n");
        // Checked before publishing, so an empty result never replaces a saved catalog.
        stage = "catalog verification";
        if (!result.models.length) throw new Error(`No Claude models have complete, verified metadata:\n${excluded}`);
        stage = "saving the catalog";
        const accepted = await context.publish({ persist: { models: result.models, checkedAt: Date.now() }, update: () => {
          models = result.models;
          refreshedAt = Date.now();
        } });
        if (!accepted) return;
        if (excluded) {
          const message = `Claude DirectSDK excluded models with incomplete metadata:\n${excluded}`;
          logTransportEvent({ kind: "catalog_excluded", message });
          report(message);
        }
      } catch (error) {
        if (context.signal.aborted) throw error;
        // Most failures are transient (network, documentation wording, the
        // deadline). The saved catalog and the listed models stay, so the next
        // start can still select a model; the next refresh retries.
        refreshedAt = 0;
        const reason = deadline.aborted ? "the 12-second deadline passed" : errorMessage(error);
        const kept = models.length
          ? `Keeping the last verified catalog (${models.map(model => model.id).join(", ")}).`
          : "No verified catalog is saved, and no pinned fallback is used.";
        const message = `Claude DirectSDK catalog refresh failed during ${stage}: ${reason}. ${kept}`;
        logTransportEvent({ kind: "catalog_refresh", message, stage, cause: causeChain(error) });
        report(message);
        throw new Error(message, { cause: error });
      }
    },
    stream: (model, context, options) => streamSimple(model, context, options as SimpleStreamOptions),
    streamSimple,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The causes under an error, outermost first, so the log keeps the root cause. */
function causeChain(error: unknown): string | undefined {
  const causes: string[] = [];
  for (let value = error; value !== undefined; value = value instanceof Error ? value.cause : undefined) {
    if (value !== error) causes.push(errorMessage(value));
    if (value instanceof AggregateError) causes.push(...value.errors.map(errorMessage));
  }
  return causes.length ? causes.join(" <- ") : undefined;
}

export function streamSimple(
  model: Model<Api>, context: TranscriptContext, options?: SimpleStreamOptions,
): AssistantMessageEventStream {
  return lazyStream(model, async () => {
    const { streamClaudeDirectSdk } = await import("./sdk/stream.js");
    return streamClaudeDirectSdk(model, context, options);
  });
}
