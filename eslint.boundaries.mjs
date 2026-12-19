// The data-layer boundary (ADR-0002): `@supabase/*` is imported only inside `packages/db`; everything
// else goes through `@fa/db`. One definition, used by:
//   eslint.config.mjs           packages/* (except packages/db) and every app without a config of its
//                               own — a new one is covered from its first file
//   apps/admin/eslint.config.mjs  apps/admin, no exceptions
//   apps/web/eslint.config.mjs  apps/web, with its list of files that still import it directly

const MESSAGE =
  "Import Supabase only inside packages/db (ADR-0002). Use @fa/db — clients from '@fa/db/server' or '@fa/db/client', types from '@fa/db/database.types'.";
const SUPABASE = "[value=/^@supabase\\u002F/]";

/** Glob characters in a Next route folder (`[slug]`) are literal in these lists. */
const literal = (path) => path.replace(/[[\]{}*?]/g, "\\$&");

/**
 * @param {{ dirs?: string[], allowDirs?: string[], allowFiles?: string[] }} options
 *   dirs: where the rule applies (default: everything the config lints); allowDirs: globs where the import is legal; allowFiles: single files still to be cleaned up
 */
export function supabaseBoundary({ dirs = [""], allowDirs = [], allowFiles = [] } = {}) {
  return {
    name: "fa/supabase-boundary",
    files: dirs.map((dir) => `${dir}**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}`),
    ignores: [...allowDirs, ...allowFiles.map(literal)],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: ["@supabase/*"], message: MESSAGE }] }],
      // The rule above sees only static import/export; these are the other ways in.
      "no-restricted-syntax": [
        "error",
        { selector: `ImportExpression > Literal${SUPABASE}`, message: MESSAGE },
        { selector: `TSImportType Literal${SUPABASE}`, message: MESSAGE },
        { selector: `CallExpression[callee.name='require'] > Literal${SUPABASE}`, message: MESSAGE },
      ],
    },
  };
}
