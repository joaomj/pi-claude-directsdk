import { test } from "node:test";
import assert from "node:assert/strict";
import type { DiscoveredModel } from "../src/discovery.ts";
import { createDirectSdkProvider } from "../src/provider.ts";
import { loadWebCatalog } from "../src/web-catalog.ts";

const DOCS = "https://platform.claude.com/docs/en";

/** Anthropic's documents, reduced to the rows the catalog reads. */
function serveDocs(models: { name: string; id: string; input: number; context: string }[]): () => void {
  const slug = (id: string) => id.replace(/^claude-/, "");
  const pages = new Map<string, string>([
    [`${DOCS}/about-claude/models/overview.md`,
      models.map(m => `[${m.name}](${DOCS}/models/${slug(m.id)}/overview)`).join("\n")],
    [`${DOCS}/about-claude/pricing.md`, [
      "| Model | Base input tokens | 5m cache writes | 1h cache writes | Cache hits and refreshes | Output tokens |",
      "| :-- | :-- | :-- | :-- | :-- | :-- |",
      ...models.map(m => `| ${m.name} | $${m.input} / MTok | $${m.input * 1.25} / MTok | $${m.input * 2} / MTok | $${m.input / 10} / MTok | $${m.input * 5} / MTok |`),
      "",
      "| Cache operation | Multiplier | Duration |",
      "| :-- | :-- | :-- |",
      "| 5-minute cache write | 1.25x | Cache valid for 5 minutes |",
      "| 1-hour cache write | 2x | Cache valid for 1 hour |",
    ].join("\n")],
    [`${DOCS}/build-with-claude/effort.md`, "| Level | Notes |\n| :-- | :-- |\n| low | Fast. |\n| max | Available on every model. |"],
    [`${DOCS}/build-with-claude/mid-conversation-system-messages.md`,
      `Mid-conversation system messages are available on ${models.map(m => m.name).join(", ")}. ` +
      "Mid-conversation tool changes are in beta on the same models."],
    ...models.map(m => [`${DOCS}/models/${slug(m.id)}/overview.md`, [
      "| Platform | Model ID |", "| :-- | :-- |", `| Claude API | \`${m.id}\` |`, "",
      "| Feature | Value |", "| :-- | :-- |",
      "| Input → output | Text and images → text |", "| Thinking | Adaptive |", "| Default effort | `high` |",
      `| Context window | ${m.context} |`, "| Max output | 128K tokens |",
    ].join("\n")] as [string, string]),
  ]);
  const original = globalThis.fetch;
  globalThis.fetch = async (url: string | URL | Request) => {
    const page = pages.get(String(url));
    return page === undefined ? new Response("missing", { status: 404 }) : new Response(page);
  };
  return () => { globalThis.fetch = original; };
}

const pick = (alias: string, id: string): DiscoveredModel => ({
  id, alias, label: alias, description: "", supportsEffort: true, supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"],
});

test("a new model version keeps the family ID that settings name, with the new version's metadata", async () => {
  const restore = serveDocs([
    { name: "Claude Opus 5.6", id: "claude-opus-5-6", input: 3, context: "2M tokens" },
    { name: "Claude Sonnet 5.5", id: "claude-sonnet-5-5", input: 2, context: "1M tokens" },
    { name: "Claude Haiku 5.5", id: "claude-haiku-5-5", input: 1, context: "1M tokens" },
    { name: "Claude Fable 5.2", id: "claude-fable-5-2", input: 8, context: "1M tokens" },
  ]);
  try {
    const result = await loadWebCatalog([
      pick("default", "claude-opus-5-6"), pick("opus", "claude-opus-5-6"), pick("sonnet", "claude-sonnet-5-5"),
      pick("haiku", "claude-haiku-5-5"), pick("claude-fable-5-2[1m]", "claude-fable-5-2"),
    ], AbortSignal.timeout(5_000));
    assert.deepEqual(result.warnings, []);
    assert.deepEqual(result.models.map(m => m.id), ["haiku", "opus", "sonnet"]);
    const opus = result.models.find(m => m.id === "opus")!;
    assert.equal(opus.name, "Claude Opus 5.6 (subscription)");
    assert.equal(opus.contextWindow, 2_000_000);
    assert.equal(opus.cost.input, 3);
    // Pi warms the prompt cache only for a model that declares its lifetime.
    assert.equal(opus.promptCache, undefined);
  } finally {
    restore();
  }
});

test("a family missing from the picker is reported, and the other families stay usable", async () => {
  const restore = serveDocs([
    { name: "Claude Sonnet 5.5", id: "claude-sonnet-5-5", input: 2, context: "1M tokens" },
    { name: "Claude Haiku 5.5", id: "claude-haiku-5-5", input: 1, context: "1M tokens" },
  ]);
  try {
    const result = await loadWebCatalog(
      [pick("sonnet", "claude-sonnet-5-5"), pick("haiku", "claude-haiku-5-5")], AbortSignal.timeout(5_000));
    assert.deepEqual(result.models.map(m => m.id), ["haiku", "sonnet"]);
    assert.match(result.warnings.join("\n"), /^opus .*update Claude Code/);
  } finally {
    restore();
  }
});

test("a restored snapshot from an earlier release no longer lets Pi warm the prompt cache", async () => {
  const provider = createDirectSdkProvider(() => {});
  const stored = {
    checkedAt: 1,
    models: [{ id: "opus", name: "Claude Opus 5.6", api: "claude-directsdk", provider: "claude-directsdk", promptCache: { short: 300, long: 3600 } }],
  };
  // The test context only carries what refreshModels reads on the cache-only path.
  await provider.refreshModels!({
    allowNetwork: false, signal: new AbortController().signal, stored,
    publish: async ({ update }: { update?: () => void }) => { update?.(); return true; },
  } as never);
  const [model] = provider.getModels();
  assert.equal(model?.name, "Claude Opus 5.6 (last verified snapshot)");
  assert.equal(model?.promptCache, undefined);
});
