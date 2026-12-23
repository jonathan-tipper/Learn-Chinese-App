import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  findNewAdvisories,
  findUnverifiableEntries,
  parseAudit,
  parseExceptions
} from "@/scripts/review-dependencies";

const workflow = readFileSync(".github/workflows/merge-checks.yml", "utf8");
const ruleset = JSON.parse(readFileSync(".github/rulesets/main.json", "utf8"));

describe("merge check configuration", () => {
  it("requires exactly the checks that the workflow reports", () => {
    const jobNames = [...workflow.matchAll(/^ {4}name: (.+)$/gm)].map((match) => match[1]);
    const jobIds = workflow.split(/^jobs:$/m)[1].match(/^ {2}[\w-]+:$/gm) ?? [];
    const contexts = ruleset.rules
      .find((rule: { type: string }) => rule.type === "required_status_checks")
      .parameters.required_status_checks.map((check: { context: string }) => check.context);

    expect(jobNames).toHaveLength(jobIds.length);
    expect([...contexts].sort()).toEqual([...jobNames].sort());
  });

  it("cannot pass by skipping a job", () => {
    expect(workflow).not.toMatch(/^\s*(if|needs|paths|paths-ignore|continue-on-error):/m);
  });

  it("keeps pull request code away from secrets and write access", () => {
    const settings = workflow.replace(/^\s*#.*$/gm, "");
    expect(settings).not.toContain("pull_request_target");
    expect(settings).not.toMatch(/secrets\b/);
    expect(settings).not.toMatch(/:\s*write\b|write-all/);
    expect(settings.match(/^\s*permissions:\n\s+contents: read$/gm)).toHaveLength(1);
    expect(settings.match(/permissions:/g)).toHaveLength(1);
    expect(settings.match(/persist-credentials: false/g)).toHaveLength(
      settings.match(/actions\/checkout@/g)?.length ?? 0
    );
  });

  it("pins every action to a commit", () => {
    const actions = [...workflow.matchAll(/uses: (\S+)/g)].map((match) => match[1]);
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) expect(action).toMatch(/@[0-9a-f]{40}$/);
  });
});

const finding = (name: string, id: string) => ({
  name,
  severity: "high",
  title: `Fixture advisory in ${name}`,
  url: `https://github.com/advisories/${id}`
});

describe("dependency review", () => {
  const base = parseAudit({
    vulnerabilities: { existing: { via: [finding("existing", "GHSA-aaaa-aaaa-aaaa")] } }
  });
  const regressed = parseAudit({
    vulnerabilities: {
      existing: { via: [finding("existing", "GHSA-aaaa-aaaa-aaaa")] },
      added: { via: [finding("added", "GHSA-bbbb-bbbb-bbbb")] },
      parent: { via: ["added"] }
    }
  });

  it("reports only the advisory that the lockfile change adds", () => {
    expect(findNewAdvisories(base, base, [])).toEqual([]);
    expect(findNewAdvisories(base, regressed, [])).toEqual([
      expect.objectContaining({ id: "GHSA-bbbb-bbbb-bbbb", package: "added", severity: "high" })
    ]);
  });

  it("accepts a recorded exception for that advisory and package only", () => {
    const exception = {
      advisory: "GHSA-bbbb-bbbb-bbbb",
      package: "added",
      reason: "Not reachable",
      issue: "#1"
    };
    expect(findNewAdvisories(base, regressed, [exception])).toEqual([]);
    expect(findNewAdvisories(base, regressed, [{ ...exception, package: "other" }])).toHaveLength(1);
  });

  it("rejects an exception without a reason or a tracking issue", () => {
    const exception = { advisory: "GHSA-x", package: "added", reason: "Not reachable", issue: "#1" };
    expect(parseExceptions([exception])).toEqual([exception]);
    expect(() => parseExceptions([{ ...exception, reason: " " }])).toThrow(/reason/);
    expect(() => parseExceptions([{ ...exception, issue: undefined }])).toThrow(/issue/);
    expect(() => parseExceptions({})).toThrow(/list/);
  });

  it("fails when npm returns an error instead of a report", () => {
    expect(() => parseAudit({ message: "registry unavailable", error: {} })).toThrow(/npm audit/);
    expect(() => parseAudit(null)).toThrow(/npm audit/);
  });

  it("flags entries from outside the registry or without an integrity hash", () => {
    const resolved = "https://registry.npmjs.org/ok/-/ok-1.0.0.tgz";
    expect(
      findUnverifiableEntries({
        packages: {
          "": {},
          "node_modules/ok": { resolved, integrity: "sha512-fixture" },
          "node_modules/ok/node_modules/bundled": { inBundle: true },
          "node_modules/no-hash": { resolved },
          "node_modules/elsewhere": {
            resolved: "https://registry.npmjs.org.example.com/x.tgz",
            integrity: "sha512-fixture"
          },
          "node_modules/linked": { resolved: "../linked", link: true }
        }
      })
    ).toEqual(["node_modules/no-hash", "node_modules/elsewhere", "node_modules/linked"]);
  });

  it("accepts the committed lockfile and exceptions", () => {
    expect(findUnverifiableEntries(JSON.parse(readFileSync("package-lock.json", "utf8")))).toEqual([]);
    expect(() =>
      parseExceptions(JSON.parse(readFileSync(".github/dependency-exceptions.json", "utf8")))
    ).not.toThrow();
  });
});
