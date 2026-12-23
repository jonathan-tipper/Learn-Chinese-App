# Merge checks

`.github/workflows/merge-checks.yml` runs on every pull request and on every push to `main`.
It uses no secrets, has read access only and never deploys, so pull requests from forks get the
same result as branches in this repository.

| Required check | What it proves |
| --- | --- |
| `Typecheck` | The source compiles without any generated types |
| `Lint` | ESLint reports no errors |
| `Unit tests` | Vitest passes with the fixture configuration in `vitest.config.ts` |
| `Production build` | The app builds without credentials, and pages and routes match the types Next.js generates |
| `Dependency review` | The lockfile adds no known advisory, and every package comes from the npm registry with an integrity hash |

`.nvmrc` pins the exact Node release, which also fixes the npm version bundled with it. Keep its
major version the same as the Node.js version set in the Vercel project.

## Make the checks required

The workflow reports results but does not block a merge until a repository admin adds the ruleset.
Do this after the workflow is on `main` and has passed there once:

```bash
gh api --method POST repos/{owner}/{repo}/rulesets --input .github/rulesets/main.json
```

After that, changes reach `main` only from a branch that is up to date with it and has all five
checks passing. This applies to admins too, and direct pushes to `main` are refused. An open pull
request created earlier needs `main` merged into it before it reports the checks.

To suspend the rule in an emergency, set the ruleset to Disabled under Settings → Rules → Rulesets,
and set it back to Active afterwards.

## Change a check

- A required check is matched by job name. When renaming a job, update `.github/rulesets/main.json`
  in the same pull request; a test fails if they differ. The ruleset on GitHub does not read this
  file, so an admin must also update it. Until then the pull request waits for the old name. To
  recover, restore the old job name.
- GitHub treats a job skipped by `if` or `needs` as passing, and a workflow skipped by a path filter
  leaves its checks waiting. Do not add any of these.
- A newer push to a pull request cancels the older run. A cancelled check does not count as passing.

## When dependency review fails

The check compares `npm audit` for the pull request with the same audit of its base. Advisories
that are already in the base are not reported.

1. Prefer a fixed version, or an `overrides` entry when the package is indirect.
2. If there is no fix and the risk is acceptable, open an issue to track it and add an entry to
   `.github/dependency-exceptions.json` in the same pull request:

   ```json
   [
     {
       "advisory": "GHSA-xxxx-xxxx-xxxx",
       "package": "example",
       "reason": "Used only at build time on trusted input",
       "issue": "#123"
     }
   ]
   ```

   The exception covers that advisory in that package only. It is part of the diff, so a maintainer
   accepts it by reviewing and merging. Contributors do not need extra access to propose one.
3. Remove the entry when the dependency is fixed.

A package from outside the npm registry, or without an integrity hash, has no exception. If the
audit service is unavailable the check fails; re-run it.
