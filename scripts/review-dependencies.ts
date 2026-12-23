/**
 * Compares the lockfile under review with a base revision and fails when the change adds a known
 * advisory or an entry that npm cannot verify. Advisories already present in the base are not
 * reported, so a newly published advisory never blocks an unrelated pull request.
 *
 * Usage: npm run review:dependencies -- <base revision>
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const REGISTRY = "https://registry.npmjs.org/";
const EXCEPTIONS_FILE = ".github/dependency-exceptions.json";

export type Advisory = { id: string; package: string; severity: string; title: string };
export type Exception = { advisory: string; package: string; reason: string; issue: string };

type Lockfile = {
  packages?: Record<
    string,
    { resolved?: string; integrity?: string; link?: boolean; inBundle?: boolean }
  >;
};

const keyOf = (id: string, packageName: string) => `${id} ${packageName}`;

/** Fails closed: a registry error must not read as "no advisories". */
export function parseAudit(report: unknown): Advisory[] {
  const vulnerabilities = (report as { vulnerabilities?: unknown } | null)?.vulnerabilities;
  if (!vulnerabilities || typeof vulnerabilities !== "object") {
    throw new Error("npm audit did not return a vulnerability report. Re-run the check.");
  }

  const advisories = new Map<string, Advisory>();
  for (const entry of Object.values(vulnerabilities as Record<string, { via?: unknown[] }>)) {
    for (const via of entry.via ?? []) {
      // String entries only point at another vulnerable package, which has its own entry.
      if (!via || typeof via !== "object") continue;
      const { name, severity, title, url } = via as Record<string, string>;
      const id = url.split("/").pop() ?? url;
      advisories.set(keyOf(id, name), { id, package: name, severity, title });
    }
  }
  return [...advisories.values()];
}

export function findUnverifiableEntries(lockfile: Lockfile): string[] {
  if (!lockfile.packages) throw new Error("package-lock.json has no packages section.");
  return Object.entries(lockfile.packages)
    .filter(([location, entry]) => {
      // The root project has no tarball, and a bundled package is covered by its parent's hash.
      if (location === "" || entry.inBundle) return false;
      return entry.link || !entry.integrity || !entry.resolved?.startsWith(REGISTRY);
    })
    .map(([location]) => location);
}

export function parseExceptions(value: unknown): Exception[] {
  if (!Array.isArray(value)) throw new Error(`${EXCEPTIONS_FILE} must contain a list.`);
  for (const entry of value) {
    for (const field of ["advisory", "package", "reason", "issue"]) {
      if (typeof entry?.[field] !== "string" || !entry[field].trim()) {
        throw new Error(`Every entry in ${EXCEPTIONS_FILE} needs a non-empty "${field}".`);
      }
    }
  }
  return value;
}

export function findNewAdvisories(
  base: Advisory[],
  head: Advisory[],
  exceptions: Exception[]
): Advisory[] {
  const allowed = new Set([
    ...base.map((advisory) => keyOf(advisory.id, advisory.package)),
    ...exceptions.map((exception) => keyOf(exception.advisory, exception.package))
  ]);
  return head.filter((advisory) => !allowed.has(keyOf(advisory.id, advisory.package)));
}

function audit(manifest: string, lockfile: string): Advisory[] {
  // A separate directory keeps the project's own npm configuration out of the audit.
  const directory = mkdtempSync(path.join(tmpdir(), "dependency-review-"));
  try {
    writeFileSync(path.join(directory, "package.json"), manifest);
    writeFileSync(path.join(directory, "package-lock.json"), lockfile);
    // npm exits non-zero whenever it finds an advisory, so the report decides the outcome.
    const { stdout } = spawnSync(
      "npm",
      ["audit", "--json", "--package-lock-only", `--registry=${REGISTRY}`],
      { cwd: directory, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
    );
    let report: unknown = null;
    try {
      report = JSON.parse(stdout);
    } catch {
      // parseAudit reports the missing result.
    }
    return parseAudit(report);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function main(baseRevision: string | undefined): number {
  if (!baseRevision || baseRevision.startsWith("-")) {
    throw new Error("Usage: npm run review:dependencies -- <base revision>");
  }
  const atBase = (file: string) =>
    execFileSync("git", ["show", `${baseRevision}:${file}`], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024
    });

  const lockfile = readFileSync("package-lock.json", "utf8");
  const exceptions = parseExceptions(JSON.parse(readFileSync(EXCEPTIONS_FILE, "utf8")));
  const unverifiable = findUnverifiableEntries(JSON.parse(lockfile));
  const base = audit(atBase("package.json"), atBase("package-lock.json"));
  const head = audit(readFileSync("package.json", "utf8"), lockfile);
  const added = findNewAdvisories(base, head, exceptions);

  for (const location of unverifiable) {
    console.error(`Not a registry package with an integrity hash: ${location}`);
  }
  for (const advisory of added) {
    console.error(
      `New ${advisory.severity} advisory: ${advisory.package} ${advisory.id} ${advisory.title}`
    );
  }
  console.log(
    `Advisories: ${base.length} in the base, ${head.length} in this change, ${added.length} new.`
  );
  if (!added.length && !unverifiable.length) return 0;
  console.error("See docs/merge-checks.md for how to resolve or accept these.");
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main(process.argv[2]);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
