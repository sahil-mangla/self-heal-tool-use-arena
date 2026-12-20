# 20-Second Outreach GIF Checklist

Target: **`Composal` follow-up (Jan 25)** + **`Xulux` (YC W27)**, **`Tesser` (YC W27)**, `AgentWeb`, `Conifer`, `Simulithic`, `Mirrors`, `Boxes.dev`.

## Prep (1 minute)
- [ ] Run `npm run dev` (or open deployed Vercel URL) in a clean browser window.
- [ ] Set window size to **1280×720** (sharp, readable inside email/Twitter/Slack previews).
- [ ] Hide bookmarks bar, extensions bar, and desktop notifications.
- [ ] Start on **`Stripe-like Billing`** (`billing-openapi`) — biggest visual delta (`10% → 100%, +90 pp`).
- [ ] Start recorder (QuickTime / Kap / CleanShot X / Screen Studio) at 30fps, export as GIF (`10–15 fps`, `< 8 MB`).

## Exact 20-Second Shot List
| Time | Action on Screen | What Viewer Immediately Gets |
|---|---|---|
| `0:00 – 0:03` | Land on hero + 3 spec cards (`10% → 100%`, `50% → 100%`, `100% → 100%`). Click **Run Arena**. | Zero login, zero setup, instant motion. |
| `0:03 – 0:08` | Animated replay sweeps Baseline `FAIL` traces (`enum_hallucination`, `bad_format`), then flips to `PASS` with `FAIL → PASS` badges. | Real validator catching real parameter bugs + auto-healing. |
| `0:08 – 0:12` | Click **Failure Heatmap** tab → switch **By Parameter** → click a hot cell (`currency` or `reason`) to jump straight to filtered failing traces. | Root-cause diagnosis in 1 click. |
| `0:12 – 0:17` | Click **Auto-Patch Diff (21)** tab. Slowly scroll past the green `Safe Patch Verified` bar (`✓ JSON Schema Valid`, `✓ Required Preserved`, `✓ Types Preserved`) and colorized unified diff. | Minimal, safe, auditable schema diff — not prompt-hacked. |
| `0:17 – 0:20` | Hold on headline banner **`10% → 100% (+90 pp) · 9 Fixed · 0 Regressions`** + hover **Patched JSON** / **Report .md** export buttons. | Crisp, shareable, measurable outcome. |

## Cold Outreach Blurps (Copy-Paste Ready)
- **`Composal` follow-up (Jan 25):**
  > Built a zero-login **Self-Healing Tool-Use Arena** over the weekend: drop in an OpenAPI/MCP spec, catch strict `ajv` + contract failures in a clickable heatmap, emit a safe auto-patch diff (required fields & types preserved), and re-run to verify zero regressions. On a messy Stripe-like billing spec (`qwen3.5:9b`), it moved pass rate **10% → 100% (+90 pp, 0 regressions)**. Live demo + 20s GIF below — happy to run it against one of your trickiest tool schemas if useful.
- **Resume bullet (exact verified numbers):**
  > **Self-Healing Tool-Use Arena** — Built a zero-login Next.js/TypeScript benchmark arena that parses OpenAPI/MCP specs, runs strict `ajv` + contract validation, visualizes failures in a clickable heatmap, and generates invariant-checked schema diffs (`required`/types preserved). Benchmarked on 30 real edge-case tasks (`qwen3.5:9b`, local Ollama): **53.3% → 100% pass rate (+46.7 pp, 14 fixed, 0 regressions, 27 safe edits)**; supports live BYOK runs across OpenRouter, OpenAI, Anthropic, and Gemini.
