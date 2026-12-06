# F11 · `tsx` moves to runtime `dependencies` (vision q9)

## the fork

skills run `.ts` files at run time. the vision left q9 open:

- **A** — move `tsx` to `dependencies`; skills run `node <role's tsx>/cli <skill>.ts`
- **B** — ship compiled `.js` skills; keep `tsx` a devDependency (the peer roles bhrain and bhuild
  both keep `tsx` in `devDependencies`)

## taken: A, and why

- `browser.action` loads the **consumer's** `.play.ts` playbook at run time. that needs a
  typescript loader in the consumer's box regardless of how the skills ship — B would still owe a
  runtime loader for playbooks
- A is one line in `package.json` and one helper (`browser_run_ts`); B is a build change plus a
  loader for playbooks
- the role's own `tsx` is found from the skill's physical path, so pnpm vs npm never matters

## rework

clean — swap `browser_run_ts` to `node <skill>.js` and keep a loader for playbooks; no caller
shape changes.

## confidence: 85%, why not higher

- it diverges from the peer roles' convention (B), which a reviewer may prefer for install size
- node ≥ 22.6 can strip types natively; a later node floor could drop `tsx` entirely

## where

`package.json` · `browser.lib.sh` § `browser_run_ts` · vision q9

## verdict

best-guessed by the driver; not yet ruled.
