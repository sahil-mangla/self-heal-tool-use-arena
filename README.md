# Self-Healing Tool-Use Arena

Zero-login benchmark arena that runs messy **OpenAPI 3.x** and **MCP tool schemas** through strict `ajv` + backend contract validation, maps parameter failures into a clickable **failure heatmap**, emits a minimal **safe auto-patch schema diff**, and re-runs the exact same tasks to prove the **before → after pass-rate delta** with zero regressions.

No auth. No database. No fabricated metrics — replay fixtures are checked directly into `src/lib/fixtures/` from real recorded runs.

**[Live Demo → self-heal-tool-use-arena.vercel.app](https://self-heal-tool-use-arena.vercel.app)**

![Self-Healing Tool-Use Arena 20-second demo](demo-20s.gif)

## Real Recorded Benchmark Results

Every replay fixture checked into `src/lib/fixtures/` comes from a real run (`temperature: 0`, strict `ajv` + contract validation, zero fabricated metrics, zero HTTP/API errors):

| Spec | Format | 3 Models Recorded | Before | After | Delta | Fixed | Regressions | Schema Edits |
|---|---|---|---:|---:|---:|---:|---:|---:|
| [`billing-openapi`](specs/billing-openapi.yaml) | OpenAPI 3.0 YAML | **OpenRouter:** `nemotron-3.5-lightning`, `toolcall`, `lfm-3-1.7b` | 2/30 (6.7%) | 30/30 (100%) | **+93.3 pp** | 28 | 0 | 24 |
| [`deploy-ops-openapi`](specs/deploy-ops-openapi.yaml) | OpenAPI 3.0 YAML | **NVIDIA NIM:** `nemotron-3-ultra-550b`, `super-vl-120b`, `lightning-30b` | 3/30 (10.0%) | 29/30 (96.7%) | **+86.7 pp** | 26 | 0 | 18 |
| [`calendar-booking`](specs/calendar-booking.json) | MCP JSON | **NVIDIA NIM:** `nemotron-3-ultra-550b`, `super-vl-120b`, `lightning-30b` | 16/30 (53.3%) | 30/30 (100%) | **+46.7 pp** | 14 | 0 | 6 |
| **Combined** | **3 specs · 90 pairs (180 calls)** | **6 distinct models across 3 orgs** | **21/90 (23.3%)** | **89/90 (98.9%)** | **+75.6 pp** | **68** | **0** | **48** |

Per-model breakdown (**0 HTTP/API errors** across all 180 calls):
- **`billing-openapi`** (OpenRouter, 2026-12-21): `nemotron-3.5-lightning` **0/10 → 10/10**, `toolcall` **1/10 → 10/10**, `lfm-3-1.7b` **1/10 → 10/10**
- **`deploy-ops-openapi`** (NVIDIA NIM, 2026-12-22): `nemotron-3-ultra-550b-a55b` **1/10 → 10/10**, `nemotron-3.5-super-vl-120b-a12b` **1/10 → 10/10**, `nemotron-3.5-lightning-30b-a3b` **1/10 → 9/10**
- **`calendar-booking`** (NVIDIA NIM, 2026-12-22): `nemotron-3-ultra-550b-a55b` **6/10 → 10/10**, `nemotron-3.5-super-vl-120b-a12b` **5/10 → 10/10**, `nemotron-3.5-lightning-30b-a3b` **5/10 → 10/10**

*(Also recorded in [`src/lib/fixtures/github-mcp.json`](src/lib/fixtures/github-mcp.json): `github-mcp` scored 10/10 → 10/10 on `qwen3.5:9b` with 0 unnecessary edits, so it was swapped out of the 3 featured cards in favor of `deploy-ops-openapi`.)*

Every auto-generated patch passed all 3 safety invariants enforced by [`src/lib/arena/patcher.ts`](src/lib/arena/patcher.ts):
- **`validJsonSchema = PASS`** (compiled via `ajv`)
- **`requiredFieldsPreserved = PASS`** (never strips `required` fields at root or nested levels)
- **`typesPreserved = PASS`** (never widens or drops property types)

Raw recorded traces live in:
- [`src/lib/fixtures/billing-openapi.json`](src/lib/fixtures/billing-openapi.json)
- [`src/lib/fixtures/calendar-booking.json`](src/lib/fixtures/calendar-booking.json)
- [`src/lib/fixtures/github-mcp.json`](src/lib/fixtures/github-mcp.json)

## What You Can Do in the Web App

1. **Instant Replay (Zero Login):** Pick any of the 3 pre-loaded messy specs and click **Run Arena** to watch Baseline → Auto-Patch → Re-Run replay in <10 seconds.
2. **Paste Custom Specs:** Paste your own OpenAPI JSON/YAML or MCP tool definitions JSON and run live via **Live BYOK** (OpenRouter, OpenAI, Anthropic, or Gemini — keys stay only in browser `localStorage`).
3. **Inspect Traces Side-by-Side:** Compare emitted tool calls, latency, token counts, exact validator error reasons, and `FAIL → PASS` flips.
4. **Click Any Heatmap Cell:** Switch between `Model × Failure Mode` and `Model × Parameter`, then click any non-zero cell to filter straight to those failing traces.
5. **Audit the Diff & Export:** View the colorized unified diff with 1-line edit rationales, then export the **Patched JSON** or **Markdown Benchmark Report** in 1 click.

## Architecture

```text
specs/                          # 3 intentionally messy specs (OpenAPI YAML & MCP JSON)
src/
├── lib/arena/
│   ├── types.ts                # Core schema, trace, heatmap, patch & delta types
│   ├── parser.ts               # OpenAPI 3.x JSON/YAML ($ref deref) + MCP JSON parser
│   ├── task-generator.ts       # Deterministic contract-backed test tasks + custom synthesis
│   ├── validator.ts            # Strict ajv JSON Schema + contract & mutual-exclusion checks
│   ├── classifier.ts           # Pass rates, Model×Mode/Param heatmap, failure clustering
│   ├── patcher.ts              # Safe auto-patcher + invariant checker + unified diff
│   ├── runner.ts               # Adapter for OpenRouter / OpenAI / Anthropic / Gemini / Ollama
│   └── delta.ts                # Before→after delta, regression check, Markdown exporter
├── lib/fixtures/               # Checked-in real recorded runs + typed loader
├── cli/run-arena.ts            # CLI runner (--dry-run, --provider, --models, --record)
├── components/                 # TracePanel, ArenaHeatmap, SchemaDiffViewer, ByokModal, Workspace
└── app/                        # Next.js App Router UI + /api/run BYOK endpoint
tests/                          # 7 vitest suites (19 unit tests)
```

## Quick Start

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # run 7 vitest suites (19 tests)
npm run typecheck    # tsc --noEmit
npm run build        # production Next.js build
```

## Running Real Benchmarks via CLI

```bash
# Inspect parsed tools & generated tasks without calling a model
npm run arena -- --spec billing-openapi --dry-run

# Record real benchmark fixture using local Ollama (supports comma-separated models)
npm run arena -- --spec billing-openapi --provider ollama --models qwen3.5:9b --record

# Record 3-model comparison via OpenRouter
export OPENROUTER_API_KEY="sk-or-..."
npm run arena -- --spec billing-openapi --record
npm run arena -- --spec github-mcp --record
npm run arena -- --spec calendar-booking --record
```

## Deploying

Deploy directly to Vercel (zero environment variables required for default replay mode):

```bash
npx vercel --prod
```

## Built By

**Sahil Mangla** — Computer Engineering, Thapar Institute of Engineering & Technology  
GitHub: [@sahil-mangla](https://github.com/sahil-mangla) · Contact: `sahilmangla.official@gmail.com`
