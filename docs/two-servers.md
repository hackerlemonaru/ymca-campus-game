# Two servers: dev and production

The game runs on two ports at the same time. Changes you make show up on the dev
port only. The production port keeps the last build that compiled, so a bad change
cannot break it.

| Port | What it is | How it starts | What it shows |
| ---- | ---------- | ------------- | ------------- |
| **5173** | Dev server (Vite) | `npm run dev` | Your current files. Updates as you save. |
| **4173** | Production preview | `npm run prod` | A real build in `dist/`, served from memory. |

## Use them

```bash
# terminal 1 — dev, the port you experiment on
npm run dev            # http://127.0.0.1:5173

# terminal 2 — production, the port you fall back to
npm run prod           # builds, then http://127.0.0.1:4173
```

`npm run prod` runs `tsc` first. If the code does not compile, the build stops and
the old `dist/` is still there, so the production port keeps serving the last good
version.

## Rules that keep the two ports apart

- The dev port reads `src/` directly. Nothing is written to `dist/`.
- The production port reads `dist/` only. It never sees `src/`.
- Re-run `npm run prod` when you want the dev changes promoted to production.

## Query switches

Both ports accept the same URL switches, so an experiment can be isolated without a
code change:

| Switch | Effect |
| ------ | ------ |
| `?shadows=0` | No sun shadow map. |
| `?quality=fast` / `balanced` / `high` | Pin a quality tier. |
| `?fps=60` | Move the frame target from 30 to 60. |
| `?fp=1` | First-person view (debug). |
| `?capture=1&dpr=1` | Screenshot mode: HUD hidden, fixed pixel ratio. |
| `?perf=1` | Draw-call and frame-time overlay. |
