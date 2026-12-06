# Record and replay

A suite that needs a heavy system (database, queues, containers) can record it once and replay it
on every run: `const { test, expect, agora, sorteio, uuid, sql } = replayFixtures({ record, baseURL,
dir, root, isApi })` from `anye2e/replay`. Recording runs only against a throwaway host (localhost,
`*.test`, `*.localhost`) and saves each answer with tokens, e-mails, CPF, CNPJ and phones replaced
by fixed placeholders; review the recording before committing it anyway. Use `agora()`, `sorteio()`
and `uuid()` instead of `Date.now()`, `Math.random()` and random ids, and `sql()` for direct
queries, so recording and replay see the same values. Record again when the API changes.

When a change reaches server code a recording answered, `npx anye2e recordings stale` lists the
recordings it made old (set `recordings.dir` in the config); `npx anye2e recordings record`
records those again and replays them once. Commit the new recordings in the same change.
