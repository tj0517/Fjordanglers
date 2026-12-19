// Package boundaries (ADR-0002). One definition, used by:
//   eslint.config.mjs             packages/* (except packages/db for Supabase) and every app without a
//                                 config of its own — a new one is covered from its first file
//   apps/admin/eslint.config.mjs  apps/admin, no exceptions
//   apps/web/eslint.config.mjs    apps/web, with its list of files that still import Supabase directly
//
// 1. Supabase: `@supabase/*` is imported only inside `packages/db`; everything else uses `@fa/db`.
// 2. Core (FA-A.05): `packages/core` also imports nothing from an app and nothing from Next.

const SUPABASE = {
  pattern: "^@supabase/",
  message:
    "Import Supabase only inside packages/db (ADR-0002). Use @fa/db — clients from '@fa/db/server' or '@fa/db/client', types from '@fa/db/database.types'.",
};
const APP_OR_NEXT = {
  // `next`, `next/…`, the app alias `@/…`, the app packages, and any path through `apps/`.
  pattern: "^next(/|$)|^@/|^@fa/(web|admin)(/|$)|(^|/)apps/",
  message:
    "packages/core imports nothing from an app or from next/* (ADR-0002). Take it as an argument; apps/web passes its own in src/lib/core-deps.ts.",
};

/** Glob characters in a Next route folder (`[slug]`) are literal in these lists. */
const literal = (path) => path.replace(/[[\]{}*?]/g, "\\$&");

/**
 * The two rules for a list of bans. Flat config keeps only the last options of a rule per file, so a
 * block for a narrower folder must carry every ban that applies there, not just its own.
 */
function bans(list) {
  return {
    "no-restricted-imports": ["error", { patterns: list.map(({ pattern, message }) => ({ regex: pattern, message })) }],
    // The rule above sees only static import/export; these are the other ways in.
    "no-restricted-syntax": [
      "error",
      ...list.flatMap(({ pattern, message }) => {
        const value = `[value=/${pattern.replaceAll("/", "\\u002F")}/]`;
        return [
          { selector: `ImportExpression > Literal${value}`, message },
          { selector: `TSImportType Literal${value}`, message },
          { selector: `CallExpression[callee.name='require'] > Literal${value}`, message },
        ];
      }),
    ],
  };
}

const EXTENSIONS = "*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}";

/**
 * @param {{ dirs?: string[], allowDirs?: string[], allowFiles?: string[] }} options
 *   dirs: where the rule applies (default: everything the config lints); allowDirs: globs where the import is legal; allowFiles: single files still to be cleaned up
 */
export function supabaseBoundary({ dirs = [""], allowDirs = [], allowFiles = [] } = {}) {
  return {
    name: "fa/supabase-boundary",
    files: dirs.map((dir) => `${dir}**/${EXTENSIONS}`),
    ignores: [...allowDirs, ...allowFiles.map(literal)],
    rules: bans([SUPABASE]),
  };
}

/** Goes after `supabaseBoundary` and repeats its ban — see `bans`. */
export function coreBoundary() {
  return {
    name: "fa/core-boundary",
    files: [`packages/core/**/${EXTENSIONS}`],
    rules: bans([SUPABASE, APP_OR_NEXT]),
  };
}
