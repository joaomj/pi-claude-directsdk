import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createDirectSdkProvider } from "../src/provider.ts";

type Publication = { persist?: unknown; update?: () => void };

const snapshot = {
  checkedAt: 1,
  models: [{ id: "opus", name: "Claude Opus", api: "claude-directsdk", provider: "claude-directsdk" }],
};

/** A provider whose discovery fails at once: the Claude Code executable is missing. */
function failingProvider(t: test.TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "directsdk-provider-"));
  const log = join(dir, "log.jsonl");
  const saved = { ...process.env };
  t.after(() => {
    process.env = saved;
    rmSync(dir, { recursive: true, force: true });
  });
  process.env["CLAUDE_DIRECTSDK_COMMAND"] = join(dir, "no-such-claude");
  process.env["CLAUDE_DIRECTSDK_LOG"] = log;
  const reports: string[] = [];
  const publications: Publication[] = [];
  const provider = createDirectSdkProvider(message => reports.push(message));
  // The test context only carries what refreshModels reads.
  const refresh = (allowNetwork: boolean, stored?: typeof snapshot) => provider.refreshModels!({
    allowNetwork,
    force: allowNetwork ? true : undefined,
    signal: new AbortController().signal,
    stored: stored && structuredClone(stored),
    publish: async (publication: Publication) => {
      publications.push(publication);
      publication.update?.();
      return true;
    },
  } as never);
  const entries = () => readFileSync(log, "utf8").trim().split("\n").map(line => JSON.parse(line));
  return { provider, refresh, reports, publications, entries };
}

test("a failed live refresh keeps the saved catalog and logs the failed stage", async (t) => {
  const { provider, refresh, reports, publications, entries } = failingProvider(t);
  await refresh(false, snapshot);
  assert.deepEqual(provider.getModels().map(model => model.id), ["opus"]);

  await assert.rejects(refresh(true, snapshot), /catalog refresh failed during Claude Code model discovery/);
  // One transient failure must not cost the next start its models.
  assert.equal(publications.some(publication => publication.persist === null), false);
  assert.deepEqual(provider.getModels().map(model => model.id), ["opus"]);
  assert.equal(reports.length, 1);
  assert.match(reports[0] ?? "", /Keeping the last verified catalog \(opus\)/);

  const [entry, ...rest] = entries();
  assert.equal(rest.length, 0);
  assert.equal(entry.kind, "catalog_refresh");
  assert.equal(entry.stage, "Claude Code model discovery");
  assert.equal(entry.message, reports[0]);
});

test("a failed live refresh with no saved catalog says that no model is available", async (t) => {
  const { provider, refresh, reports, entries } = failingProvider(t);
  await assert.rejects(refresh(true), /catalog refresh failed/);
  assert.deepEqual(provider.getModels(), []);
  assert.match(reports[0] ?? "", /No verified catalog is saved, and no pinned fallback is used/);
  assert.equal(entries()[0].kind, "catalog_refresh");
});
