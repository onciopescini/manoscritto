# Empirical Evaluation: Recall, Cost, and Architecture Trade-offs

> Anonymized experimental log from benchmarking **Manoscritto** against a real production SaaS marketplace (~3,115 TypeScript files, 139 serverless functions, 470 SQL migrations) with a pre-existing ground-truth census of 28 money-path control gaps across 19 entry points.

---

## 1. Why single-path LLM code review misses real production bugs

In our Phase 0 analysis of **1,052 review findings** across 31 architectural designs (yielding **775 confirmed bugs**), defects clustered heavily into repeatable structural families:
- Existing codebase fact mismatches (106)
- Payments, refunds, and financial invariants (101)
- Network failures and intermediate states (100)
- Verification and test gaps (90)
- Permissions & authorization boundaries (66)
- Concurrency and duplicate submissions (66)

When we ran the initial 7 isolated fresh-context reviewers ("goldfish" lenses 1–7) over a verified line-anchored manuscript of the refunds & cancellations domain (1,130 verified statements, 1,603 valid `file:line` anchors):

- **Recall against the 28 ground-truth money-path control gaps was only 7% (2 / 28).**

### Root cause
Almost all 28 ground-truth defects were **asymmetric controls across sibling paths**: a guard enforced on Path A (e.g., user-initiated cancellation rejects an already-started booking; admin refund above threshold requires second approval) was **silently absent on sibling Path B** (e.g., a secondary cancellation endpoint or seller-triggered refund).

Because the manuscript described *what each function does* — not *what it omits* — and each isolated reviewer inspected one section at a time, neither the writer nor the reviewers could see the missing check.

---

## 2. Progression: Lens 8 + Deterministic Entry-Control Matrix

We tested two incremental architectural interventions against the exact same 28-gap ground-truth benchmark:

| Iteration | Architecture | Ground-Truth Recall / Coverage | Marginal LLM Cost |
| :--- | :--- | :--- | :--- |
| **Run 1** | 7 single-path lenses over standard `file:line` manuscript | **7%** (2 / 28 surfaced) | Baseline |
| **Run 2** | + **Lens 8 (`08-strade-parallele`)**: cross-path comparison lens fed all entry-point guards simultaneously | **18%** (5 / 28 surfaced) | \$1.28 – \$1.97 |
| **Run 3** | + **Explicit `Controlli in ingresso` section** (11 fixed guard categories marked `presente` / `assente` per entry point) + **zero-LLM `matrice-controlli.mjs`** | **50%** (14 / 28 covered; 11 explicitly flagged as asymmetric absences) | \$14.95 (writer pass) + **\$0.00** (matrix script) |

### Key takeaway
In Run 3, `matrice-controlli.mjs` parsed 19 entry points × guard categories (149 cells, 78 absences) with **zero LLM tokens** and exposed that **all 11 guard categories were asymmetric across at least two sibling entry points**. An LLM reviewer picks a handful of anomalies; a deterministic set-difference script enumerates every single asymmetry.

*(Methodological caveat: Lens 8 and the entry-control matrix were designed after inspecting why Run 1 missed the 28-point census and re-measured on the same domain; treat 7% → 50% as an ablation of representation power rather than out-of-sample generalization).*

---

## 3. Controlled A/B test: Multi-stage Goldfish Chain vs. Direct Context-Rich Reviewer

Following the ablation above, we ran a controlled head-to-head experiment (`eval/confronto-diretto.mjs` + blind `eval/giudice.mjs`) on a clean neutral copy of the target codebase (with all benchmark files and prior outputs stripped):

- **System A (Manoscritto isolated chain)**: Elephant manuscript writer + anchor verifier + isolated context-free goldfish lenses + triage/deep pass.
- **System B (`revisore-diretto`)**: A single high-capability reviewer reading the raw source files directly with full repository context and an explicit budget cap.

| Metric | System A: Isolated Goldfish Chain | System B: Direct Context-Rich Reviewer |
| :--- | :---: | :---: |
| Total findings emitted | 56 | 29 |
| Ground-truth gaps matched **in full** | 4 / 28 (**14%**) | 7 / 28 (**25%**) |
| Ground-truth gaps matched **full + partial** | 10 / 28 (36%) | 10 / 28 (36%) |
| Measured run cost | **\$25.60+** (excl. initial manuscript) | **\$10.10** |
| Wall-clock time | Multi-pass | **7 minutes** |

### Why this negative result matters
On a single domain run, **the direct reviewer with raw code access achieved higher full recall (25% vs 14%) at less than half the cost (\$10.10 vs \$25.60+)** than forcing isolated reviewers through an intermediate prose manuscript — *whereas* the **deterministic `matrice-controlli.mjs` table** achieved **50% coverage** of the asymmetric gaps once entry-point presence/absence was structured.

This points directly to the v2 architectural synthesis:
1. Keep **deterministic secret redaction** (`filtro-segreti.mjs`), **dependency graphing** (`grafo.mjs`), **structured entry-point control extraction**, and **zero-LLM asymmetry matrices** (`matrice-controlli.mjs`).
2. Let deep reviewers inspect **actual code directly** around the asymmetries flagged by the matrix, rather than starving them behind a lossy prose intermediary.
