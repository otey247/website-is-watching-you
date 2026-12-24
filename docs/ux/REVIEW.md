# UX review: player-facing interface

Applied with the Human-Centered Application Design Standard (HCADS 1.1.0) in audit-and-fix mode, and its copy companion (HCAC 1.0.0) for every visible string. The full before-and-after copy record is in [copy-changes.md](copy-changes.md), generated and verified with the HCAC offline tool from [copy-before.json](copy-before.json), [copy-plan.json](copy-plan.json) and [copy-after.json](copy-after.json).

## Scope

| Field | Value |
| --- | --- |
| Product and build | The Website Is Watching You, base commit `19d30ce`, production build (`npm run build`) |
| Review date | 24 December 2026 |
| Reviewer | Claude Code agent. Builder and reviewer are the same agent; this is not an independent review. |
| Environment | Local `vite preview`, Chromium with SwiftShader, `?test&seed=7` |
| Roles exercised | Player (single role; there are no accounts or permissions) |
| Primary tasks | Decide whether to start; learn the controls; pause and adjust comfort settings; save, restart, leave or delete data; understand an ending; return after leaving |
| States exercised | Entry (loading and ready), privacy, controls, room, pause menu, settings (local model on with an invalid endpoint), restart and delete confirmations, ending card, left screen (saved and unsaved) |
| Devices and input | 1440 × 900 pointer and keyboard; 390 × 844 touch emulation |
| Data boundaries | No network services. Local storage only. The optional local model was not connected. |
| Applicable profile | HCADS base standard plus the project's visual profile (neutral surfaces, solid controls, no tinted fills or accent rails) |

## Outcome

The interface already had a sound base: neutral surfaces, solid buttons, a focus ring, a privacy page reachable before starting and a pause menu that stops session time. The defects were about consequences and truthfulness, not style. Several actions discarded or deleted data without saying so, two messages were inaccurate, and the controls were only documented in the README. All findings below were fixed and the affected paths rechecked in the running build.

## Findings

### F1: Destructive session actions gave no scope or warning

**Requirement:** COPY-04, INT-04 · **Location:** pause menu

"Restart", "Reset session data" and "Exit" sat in the same stack as "Resume" with identical styling. Restart and Exit discard unsaved progress; Reset deletes the saved session and settings and cannot be undone. None of this was visible before commitment.

**Fix:** The menu is now a list with a description under each session action. Restart and Delete saved data open a confirmation that states the consequence, with Cancel focused first and a solid red action button. "Exit" became "Leave without saving". Verified in e2e scenario 11.

### F2: The return screen could resume an older save without saying so

**Requirement:** COPY-05, INT-01 · **Location:** "You left the room" screen

"Go back in" loaded any save in local storage, including one older than the session just left, and otherwise started a new session. The body text ("Nothing was kept unless you saved") was the same in both cases.

**Fix:** The screen reads the save state. With a save it offers "Resume saved session" and "Start a new session"; without one it says the session was not saved and offers only "Start a new session".

### F3: The ending's privacy line was false when a save existed

**Requirement:** COPY-05 · **Location:** ending card

"It is gone when you close this tab" is untrue once the player has used Save and leave, because saves persist in local storage. "23 things touched" reported the interaction count, not distinct objects.

**Fix:** The note now depends on whether a save exists, and the count reads "23 interactions".

### F4: Quality setting help was inaccurate

**Requirement:** COPY-01, TASK-04 · **Location:** settings

"Low targets 30 fps on phones" described the adaptive resolution budget, which applies on phones at either setting. Low actually turns off depth of field and dust particles.

**Fix:** "Low turns off depth of field and floating dust. Try it if the room stutters."

### F5: A non-local model endpoint was silently ignored

**Requirement:** COPY-06, A11Y-05 · **Location:** settings, local language model

Entering a non-localhost address left the toggle on while the app quietly refused the model. Endpoint and model fields were shown even when the feature was off.

**Fix:** The fields appear only when the toggle is on. A non-local address shows an inline error, associated with the field through `aria-describedby` and `aria-invalid`.

### F6: No content information before starting

**Requirement:** COPY-04, TASK-01 · **Location:** entry screen

The entry screen did not say the experience is horror with sudden sounds and light changes, although a setting to remove them exists.

**Fix:** A short fact list (content, sound, controls, privacy) sits between the description and the Enter button. The controls line adapts to touch devices.

### F7: Keyboard and object controls were not discoverable in the app

**Requirement:** COPY-06, A11Y-01 · **Location:** entry screen, pause menu, canvas

Arrow keys, Enter/Space on the view centre, holding objects and zoom were documented only in the README.

**Fix:** A Controls panel, reachable from the entry screen and the pause menu, lists each action for pointer or touch. The canvas accessible name now mentions the keyboard controls.

### F8: Smaller interaction defects

- Escape did not close panels opened from the entry screen. It now does (e2e scenario 1).
- Keyboard focus did not move to Enter once the room had loaded. It now does, unless the player has already focused something.
- The dialog had no accessible name. It is now labelled by its heading.
- The volume slider showed no value. It now shows a percentage.
- The pause button rested at 40% opacity; it is now 72% with a neutral outline so it stays findable against dark parts of the room.
- The ending text sat on a short gradient and could overlap busy parts of the scene. The card now uses a taller, darker gradient.

## Coverage

| Requirement area | Status | Evidence | Limitation |
| --- | --- | --- | --- |
| Consequences before commitment (F1, F2) | pass | e2e `11-restart.spec.ts`, captures | |
| Truthful status (F3, F5) | pass | captures, `copy-changes.md` | Storage-blocked save failure not exercised |
| Keyboard access and focus | pass | e2e `01-explore.spec.ts`, manual tab order in captures | |
| Touch layout at 390 px | pass | e2e `12-mobile.spec.ts`, captures | Emulated, not a physical device |
| Screen reader speech | not_tested | DOM names inspected only | Needs VoiceOver or NVDA |
| Endings path | pass | e2e `10-endings.spec.ts` | |
| Real GPU frame rate | not_tested | | Software rendering only |
