# Changelog

This project uses [semantic versioning](https://semver.org/). Each version is a git tag (`vX.Y.Z`) with a GitHub release, which is what HACS uses to offer updates.

## 1.0.1

**Status panel**
- Last cleaning ("Last clean yesterday · Mop · 42 min") and mop drying (a "Mop drying" chip) moved into the status panel, so the card is just header, panel and buttons.
- On an error the panel shows what the robot reports ("Main brush jammed") instead of just "Error".
- The battery bar runs the full width of the panel, under the icon too, with a visible track, so a full battery looks full.

**New options**
- `colors` (shared with door-history-card): `icons` (default: grey surfaces and text, accent colour on icons), `minimal` (grey everywhere) or `full` (the 1.0.0 look).
- `panel`: `accent` or `neutral` to override the colour style for the status panel.
- `theme: bubble` ("Match Bubble Card"): uses Bubble Card's background colour, so the card matches Bubble Cards next to it.
- `smart_controls` (on by default): the control row shows only what makes sense now. Docked: hidden when you have routines (else just Start). Cleaning: Pause and Dock. Paused: Resume and Dock. Returning: Resume and Pause. `smart_controls: false` gives the fixed row.
- `show_alerts` (off by default): chips when a consumable is nearly worn out (main brush, side brush, filter, sensors), the dock reports a problem, or the robot's water tank is empty. Sensors are found automatically.
- `show_title: false` drops the header; the fan speed then moves into the panel label ("Cleaning · Kitchen · Turbo").

**Fixes**
- A mopping run in which the robot goes back to the dock to wash the mop (or recharge) counted as several short runs. Runs that start again within 20 minutes are now one run, and the integration's own last clean start/end sensors are used when there are any.
- Accent text looked dull on dark themes that don't tell Home Assistant they are dark (many custom themes).
- Button icons and labels are optically centred.
- "Add button" under controls starts with an empty button instead of a stop button.
- The card's code runs in its own scope, so it can't clash with other cards.

## 1.0.0

- First version: a status panel (charging, cleaning with time and area, returning, error) with a battery bar, your own routine buttons, start/pause/dock controls, last cleaning, mop drying and an optional cleaning history.
- Works with any `vacuum` entity. Battery, status, last clean, cleaning time/area and mop drying sensors are found automatically (Roborock and similar), or set them yourself.
- The last routine pressed shows as the current and last mode, read from the buttons' own history: no helpers needed.
- Themes: follow Home Assistant (light or dark), black or white; accent color picker; rounded or pill shape.
