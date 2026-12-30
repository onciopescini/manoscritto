# Manoscritto

[![CI](https://github.com/onciopescini/manoscritto/actions/workflows/ci.yml/badge.svg)](https://github.com/onciopescini/manoscritto/actions/workflows/ci.yml)
[![Node 20+](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](package.json)
[![Dependencies: 0](https://img.shields.io/badge/dependencies-zero-brightgreen.svg)](package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A **Claude Code plugin** (zero npm dependencies, pure Node 20+ `.mjs` deterministic tooling + specialized subagents) that finds **logic bugs and asymmetric security/money-path controls** in AI-built ("vibe-coded") applications by comparing what the codebase actually enforces against the founder's declared intent.

---

## The problem it solves

AI coding agents are great at making 50,000 lines of TypeScript compile, and terrible at enforcing **symmetric invariants across sibling entry points**:

- **Endpoint A** (`cancelBookingFromApp`) rejects cancellation once a booking has started.
- **Sibling Endpoint B** (`cancelBookingFromWebhook` or `partnerCancel`) performs the same state transition **without checking whether the stay has already begun**.
- **Admin refund** requires two-person approval above €250; **host-triggered refund** executes immediately for any amount.

Linters, type-checkers, and generic "review this PR" prompts miss these bugs because each file looks locally reasonable in isolation.

---

## How Manoscritto works

Manoscritto separates **deterministic Node.js static tooling** (zero tokens, 100% reproducible) from **isolated LLM verification passes**:

```text
1. /manoscritto:intento     Interviews the founder -> .manoscritto/intento.md
                            (up to 10 iron rules, money/data/auth tags, test ideas)
          │
2. /manoscritto:mappa       inventario.mjs + grafo.mjs group functions/routes into
                            features and compute cross-feature dependency graphs
          │
3. /manoscritto:scrivi      filtro-segreti.mjs redacts secrets WITHOUT shifting line numbers
                            -> writer produces a file:line-anchored manuscript + explicit
                               entry-point guard presence/absence (11 control categories)
                            -> verifica-ancore.mjs & verificatore validate 100% of file:line anchors
                            -> matrice-controlli.mjs computes the zero-LLM Asymmetry Matrix
          │
4. /manoscritto:scansiona   8 domain lenses (payments, permissions, concurrency, intermediate
                            network states, broken promises, sibling parallel paths) +
                            deterministic deduplication, backlog diffing & severity scoring
          │
5. /manoscritto:verifica    Generates & re-runs a failing reproduction test for each confirmed gap
```

### Example: Zero-LLM Entry-Control Asymmetry Matrix (`matrice-controlli.mjs`)

From the verified entry-point inventory, `matrice-controlli.mjs` builds a `Control × Entry Point` matrix without calling any model and highlights every guard applied on one path but missing on a sibling path:

```markdown
# Entry Controls — refunds-cancellations
11 controls · 19 entry points · 149 cells · 78 asymmetric "absent" cells

## Idempotency key on external refund call
Present in:
- POST /functions/v1/admin-process-refund — passes deterministic idempotencyKey — `functions/admin-process-refund/index.ts:142`
Absent in:
- POST /functions/v1/auto-cancel-expired — calls refund API without idempotencyKey — `functions/auto-cancel-expired/index.ts:88`
```

---

## Empirical benchmark (honest numbers, including where a simpler baseline won)

Unlike most agent frameworks, Manoscritto was benchmarked against a **28-defect ground-truth money-path census** on a 3,115-file production TypeScript codebase, tracking both **recall (%)** and **exact API cost (\$)**:

1. **Why naive multi-agent review fails**: Running 7 isolated single-path lenses over prose descriptions caught only **7% (2/28)** of real money-path gaps, because prose omits *absent* guards.
2. **Adding cross-path Lens 8 (`08-strade-parallele`)** lifted recall from **7% → 18%** (\$1.28–\$1.97/run).
3. **Adding explicit `present/absent` guard extraction + zero-LLM `matrice-controlli.mjs`** covered **50% (14/28)** of the ground-truth census without spending a single token on matrix comparison.
4. **Controlled A/B test (`eval/confronto-diretto.mjs`)**: We pitted the full multi-stage isolated "goldfish" chain against a single context-rich reviewer (`revisore-diretto`) reading raw code directly:
   - **Direct context-rich reviewer**: **25% full recall** (7/28) in **7 minutes** for **\$10.10**.
   - **Isolated prose-mediated chain**: **14% full recall** (4/28) for **\$25.60+**.

Full experimental data and architectural takeaways: **[`docs/EMPIRICAL_EVALUATION.md`](docs/EMPIRICAL_EVALUATION.md)**.

---

## Quick start

Requirements: **Node.js 20+** and [Claude Code](https://claude.com/claude-code) (`>= 2.1.271` for `omitClaudeMd` subagent isolation). Zero external npm packages required.

```bash
# 1. Run the 69 deterministic unit & invariant tests
npm test

# 2. Validate plugin structure (if Claude Code CLI is installed)
claude plugin validate ./plugin

# 3. Launch Claude Code in any target repository with Manoscritto loaded
claude --plugin-dir /path/to/manoscritto/plugin
```

Inside the Claude Code session:

| Command | Purpose |
| :--- | :--- |
| `/manoscritto:intento` | Guided founder interview → writes `.manoscritto/intento.md` |
| `/manoscritto:mappa` | Extracts code inventory & feature graph → `.manoscritto/grafo.json` |
| `/manoscritto:scrivi <feature>` | Builds & anchor-checks the feature manuscript + entry-control matrix |
| `/manoscritto:scansiona <feature>` | Runs the 8 lenses, deduplicates against backlog, writes `buchi.md` & `domande.md` |
| `/manoscritto:verifica <fingerprint>` | Re-runs the reproduction test for a specific gap after a fix |
| `/manoscritto:esiti` | Syncs founder answers from `domande.md` into gap lifecycle states |

---

## Safety & non-destructive guarantees

- **Line-preserving secret redaction (`filtro-segreti.mjs`)**: Automatically excludes `.env*`, PEM/key files, and secret folders, and masks high-entropy/token strings inline **without changing line numbers**, so `file:line` anchors stay 100% accurate while secrets never enter `.manoscritto/` caches or subagent prompts.
- **Strict write boundary**: Writes only inside `.manoscritto/` (with its own `.gitignore` for `.cache/`) in the analyzed repository. Never commits, switches branches, or executes target repo deploy scripts.

---

## Repository layout

```text
plugin/
  .claude-plugin/plugin.json   Claude Code plugin manifest
  skills/                      Slash commands (/manoscritto:intento, mappa, scrivi, scansiona, verifica, esiti)
  agents/                      Subagent definitions (scrittore, verificatore, goldfish-*, revisore-diretto, ...)
  lenti/                       8 defect lenses (facts, payments, network states, tests, permissions, concurrency, promises, parallel paths)
  scripts/                     Zero-dependency Node .mjs scripts + *.test.mjs suite (69 tests)
  prompts/ & templates/        Interviewer prompts and output templates
eval/
  confronto-diretto.mjs        Controlled A/B runner (direct reviewer vs multi-stage chain)
  giudice.mjs                  Blind ground-truth matcher
  richiamo.mjs & pareri.mjs    Recall & precision calculators
docs/
  EMPIRICAL_EVALUATION.md      English summary of the recall/cost ablation & A/B study
  architettura.md, lenti.md, formati.md, script.md, glossario.md ...  Detailed design specifications (IT)
```

> *Note on language:* The prompt templates, slash-command names, and detailed specifications in `docs/*.md` are currently written in Italian (the language in which the empirical study was conducted); the deterministic engine and plugin architecture work on any TypeScript/JavaScript/SQL codebase.

## License

MIT — see [LICENSE](LICENSE).
