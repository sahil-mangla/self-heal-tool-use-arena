# Self-Healing Tool-Use Arena

Zero-login benchmark arena that runs messy **OpenAPI 3.x** and **MCP tool schemas** through strict `ajv` + backend contract validation, maps parameter failures into a clickable **failure heatmap**, emits a minimal **safe auto-patch schema diff**, and re-runs the exact same tasks to prove the **before → after pass-rate delta** with zero regressions.

No auth. No database. No fabricated metrics — replay fixtures are checked directly into `src/lib/fixtures/` from real recorded runs.

**[Live Demo → self-heal-tool-use-arena.vercel.app](https://self-heal-tool-use-arena.vercel.app)**

![Self-Healing Tool-Use Arena 20-second demo](demo-20s.gif)

## Real Recorded Benchmark Results

Every replay fixture checked into `src/lib/fixtures/` comes from a real run (`temperature: 0`, strict `ajv` + contract validation, zero fabricated metrics, zero HTTP/API errors):

| Spec | Format | Models Recorded | Before | After | Delta | Fixed | Regressions | Schema Edits |
|---|---|---|---:|---:|---:|---:|---:|---:|
| [`billing-openapi`](specs/billing-openapi.yaml) | OpenAPI 3.0 YAML | **3 models (OpenRouter):** `nemotron-3.5-lightning`, `toolcall`, `lfm-3-1.7b` | 2/30 (6.7%) | 30/30 (100%) | **+93.3 pp** | 28 | 0 | 24 |
| [`deploy-ops-openapi`](specs/deploy-ops-openapi.yaml) | OpenAPI 3.0 YAML | `qwen3.5:9b` (local Ollama) | 1/10 (10%) | 10/10 (100%) | **+90 pp** | 9 | 0 | 18 |
| [`calendar-booking`](specs/calendar-booking.json) | MCP JSON | `qwen3.5:9b` (local Ollama) | 5/10 (50%) | 10/10 (100%) | **+50 pp** | 5 | 0 | 6 |

Per-model breakdown on the flagship 3-model **`billing-openapi`** race (2026-12-21, 0 API errors across 60 calls):
- `nvidia/nemotron-3.5-lightning:free`: **0/10 (0%) → 10/10 (100%)**
- `scaledown/toolcall:free`: **1/10 (10%) → 10/10 (100%)**
- `liquid/lfm-3-1.7b:free`: **1/10 (10%) → 10/10 (100%)**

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
