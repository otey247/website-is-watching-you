# The Website Is Watching You

**A psychological horror experience set in one ordinary room that learns how you explore it, then changes the things you are not looking at.**

You can open drawers, drag the chair, switch the lamp, take books off the shelf, study the photograph and read the notes on the computer. For a while nothing is wrong. Then the photograph is slightly different, the chair is not quite where you left it, and the computer mentions something you did several minutes ago. Everything runs in the browser with Three.js and WebGL2, and nothing leaves the tab.

**Built for:** players who want a short, replayable horror piece, and developers interested in behavioral telemetry and procedural pacing in Three.js.

[Play the current build](https://claude.ai/artifact/HneEHeHsxJazN9aUTR9ti8) · [Architecture](docs/ARCHITECTURE.md) · [Case study](docs/CASE_STUDY.md)

## See it in action

![The room a few seconds after entering: a desk with a computer, a floor lamp and a window, with the hint "Take a look around." near the bottom](docs/readme/assets/hero.webp)

| Before you start | Paused |
| --- | --- |
| ![Entry screen with the title, a one-line description, facts about content, sound, controls and privacy, and an Enter the room button](docs/readme/assets/entry.webp) | ![Pause menu over the dimmed room with Resume, Settings, Controls, Privacy, and session actions that each describe their consequence](docs/readme/assets/pause-menu.webp) |

| The photograph, inspected | The same photograph after you looked away |
| --- | --- |
| ![Close inspection of a garden photograph in a wooden frame](docs/screenshots/02-photo-inspect.jpg) | ![The same frame later, with the garden picture subtly altered](docs/screenshots/04-photo-changed.jpg) |

![The Refusal ending card over the darkened room, with the time spent, the number of interactions, a privacy note, and Start again and Leave buttons](docs/readme/assets/ending.webp)

## Key capabilities

- **Attention-aware changes:** ten times a second the room estimates what you are looking at, what is in your periphery and what is hidden. Changes happen only where you cannot see them, and freeze in place if you look mid-change.
- **A model of the player:** it tracks hesitation, avoidance, curiosity and predictability, predicts your next interaction, and occasionally gets it wrong.
- **Delayed, accurate references:** the in-room computer can mention something you really did minutes earlier. Every line is validated against the recorded events before it appears.
- **Behavior-driven pacing:** a six-phase director with 49 anomalies advances on what you did, not on elapsed time alone. Three endings (Acknowledgment, Refusal, Reversal) are opened by your own behavioral profile.
- **Comfort and safety controls:** content information before you start, a pause menu that stops session time, reduced motion, a switch for sudden light and sound events, and confirmations before anything is discarded or deleted.
- **Private by construction:** no camera, microphone, cookies, analytics or network requests. Sessions are stored only when you choose Save and leave.
- **No downloaded assets:** geometry, textures, photographs and all 29 sounds are generated at startup.

## Quick start

Run the development server locally.

```bash
git clone https://github.com/otey247/website-is-watching-you.git
cd website-is-watching-you
npm install
npm run dev
```

**Expected result:** Vite prints `Local: http://localhost:5173/`. Open it, wait for the entry screen to finish building the room, then choose **Enter the room**. Audio starts on that click, so headphones help.

For prerequisites, see [Prerequisites and compatibility](#prerequisites-and-compatibility).

### Controls

| Action | Mouse and keyboard | Touch |
| --- | --- | --- |
| Look around | Drag on empty space, or arrow keys | Swipe on empty space |
| Use or inspect | Click it, or Enter or Space for whatever is in the centre of the view | Tap it |
| Move the chair | Drag it | Drag it |
| Hold an object | Click a book, the cup or the figurine, drag to turn it, click a shelf slot to put it down | Tap, drag, tap |
| Zoom | Mouse wheel | Pinch |
| Stop inspecting | Click elsewhere or Esc | Tap elsewhere |
| Pause | Esc, or the pause button at the top right | Pause button |

The same list is available in the app from the entry screen and the pause menu.

## Prerequisites and compatibility

| Requirement | Version | Source |
| --- | --- | --- |
| Node.js | 22.12 or later | `engines` of vitest 5 and vite 8 in `node_modules` |
| npm | Bundled with Node | `package-lock.json` |
| Browser | Any current browser with WebGL2 (Chrome, Edge, Firefox, Safari) | `src/main.ts` checks for WebGL2 and shows a recovery message without it |

Main dependencies are `three` 0.186 and `xstate` 5. Frame rates have not been measured on real GPU hardware; the automated runs use software rendering.

## Architecture

A pure simulation core (`src/game/GameCore.ts` and everything it composes) is driven by a browser shell that renders the room and reports what the player sees and does. The core has no DOM or WebGL dependency, which is what makes the unit tests and seed replay possible.

```mermaid
flowchart LR
  input[Pointer, touch, keyboard] --> interaction[Interaction]
  camera[Camera and scene] --> attention[Attention estimator]
  interaction --> telemetry[Telemetry]
  attention --> observer[Observer and predictor]
  telemetry --> observer
  observer --> director[Horror Director]
  director --> executor[Executor]
  executor --> world[WorldState]
  world --> presenter[Scene presenter]
  director --> narrative[Narrative and validator]
  narrative --> screen[In-room computer]
```

- **Attention** combines a frustum test, five occlusion raycasts, the mirror, screen size and pointer distance into four classes: attended, peripheral, occluded, offscreen.
- **The Horror Director** is an XState phase machine (Normalcy, Inconsistency, Recognition, Anticipation, Confrontation, Resolution). Each anomaly declares its phases, behavioral requirements, visibility contract, cooldown and repetition limit.
- **The Executor** claims objects, checks the visibility contract every frame, and stores every change with its cause and evidence.

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for systems, cadence, rendering and determinism, [docs/BEHAVIOR.md](docs/BEHAVIOR.md) for the scoring, phases and the full anomaly catalogue, and [docs/SCHEMA.md](docs/SCHEMA.md) for event, mutation and save formats.

## Development and testing

```bash
npm run test        # 134 unit and integration tests (Vitest, headless, about 2 s)
npm run typecheck   # TypeScript, no emit
npm run build       # type-check and production build into dist/
npm run preview     # serve dist/ on http://localhost:4173
npm run test:e2e    # Playwright scenarios against the production build
```

- **Unit and integration** (`tests/unit`): telemetry, world state, attention with real three.js geometry, the Observer and predictor, narrative validation, every phase guard, Director gates, freeze-on-sight, the follower, and full `GameCore` sessions including seed replay.
- **End-to-end** (`e2e/`, 12 scenarios, desktop plus a phone viewport): starting and exploring, a mutation discovered after looking away, a delayed callback, pointer trails, phase progression, all three endings, and pause, save, restart, leave and delete. Screenshots land in `e2e-screenshots/`.

The Playwright config builds and serves the production build on port 4173, so stop any other preview server first. It runs Chromium with SwiftShader so it works without a GPU, which is slow: a full run takes around 20 minutes. Set `PLAYWRIGHT_CHROMIUM` to use a specific Chromium binary.

### Test mode and the inspector

| URL parameter | Effect |
| --- | --- |
| `?seed=<n or text>` | Fixes the random seed. The same seed and inputs replay the same session. |
| `?test` | Deterministic test mode: seed 1 by default, `window.__wiwy` test hooks, preserved drawing buffer for screenshots |
| `?speed=<0.1-50>` | Scales session time |
| `?inspector` | Opens the developer inspector at startup (dev server only) |

The developer inspector exists only in `npm run dev` builds. Press the backquote key to toggle it. It shows Observer state, phase progress, anomaly eligibility, Director decisions, the event log and live attention estimates.

## Configuration and security

There are no environment variables, accounts or secrets. Player settings live in the in-app Settings panel.

- **What is observed:** only in-scene events such as clicks, inspections, camera direction and the pointer over the canvas. There is no event type for anything else (`src/telemetry/types.ts`).
- **What is never touched:** webcam, microphone, location, files, cookies, analytics and network requests. The site never asks for a permission.
- **Storage:** session data stays in memory unless the player chooses **Save and leave**, which writes it to `localStorage`. Settings are also stored there. **Delete saved data** in the pause menu removes both.
- **Fiction boundary:** a validator rejects any message that claims access to the player's real device, files, identity or feelings (`src/narrative/validator.ts`).
- **Optional local model:** off by default. When on, it can vary message wording through an Ollama-compatible server. Only `localhost`, `127.0.0.1` and `::1` endpoints are accepted (`src/narrative/llm.ts`), it receives a short list of in-room facts, and its output passes the same validator with the authored line as the fallback.

## Documentation and support

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): systems, contracts, rendering, audio, determinism
- [docs/BEHAVIOR.md](docs/BEHAVIOR.md): attention scoring, Observer model, pacing, anomaly catalogue, endings
- [docs/SCHEMA.md](docs/SCHEMA.md): event, object state, mutation, anomaly and save formats
- [docs/CASE_STUDY.md](docs/CASE_STUDY.md): how and why the experience was built
- [docs/ux/REVIEW.md](docs/ux/REVIEW.md): the human-centered design review of the interface, with the full [copy change record](docs/ux/copy-changes.md)

This is a private repository. Raise questions and issues with the repository owner on GitHub.

## Contributing

Work on a branch and open a pull request against `master`. Before requesting review, run `npm run test` and `npm run build`, and run the Playwright scenarios that cover the area you changed. Update this README and its screenshots in the same pull request when a change affects the interface, controls, commands or privacy behavior. Check the README with:

```bash
python3 scripts/validate_readme.py README.md --check-linked-docs
```

## License

No license file is included, so no usage rights are granted beyond those of the repository owner.
