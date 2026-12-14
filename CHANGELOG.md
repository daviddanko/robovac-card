# Changelog

This project uses [semantic versioning](https://semver.org/). Each version is a git tag (`vX.Y.Z`) with a GitHub release, which is what HACS uses to offer updates.

## 1.0.6

- New `show_title` option (on by default): set `show_title: false` to drop the card header. The card then starts with the status panel, and the fan speed moves into the panel label ("Cleaning · Kitchen · Turbo").

## 1.0.5

- The battery bar now runs the full width of the status panel, under the icon too, and its empty part shows as a track, so a full battery looks full and a partly charged one is easy to read.

## 1.0.4

- **Colour styles** (`colors`, shared with door-history-card): `icons` (new default) keeps surfaces and text grey and puts the accent colour on icons; `minimal` is grey everywhere; `full` is the previous look. `panel: accent` / `panel: neutral` still override the status panel.
- **Alerts** (`show_alerts: true`, off by default): chips in the status panel when a consumable is nearly worn out (main brush, side brush, filter, sensors), the dock reports a problem, or the robot's water tank is empty. Sensors are found automatically.
- **Error text:** on an error the status panel shows what the robot reports ("Main brush jammed") instead of just "Error".
- The card's code now runs in its own scope, so it can't clash with other cards when loaded as a plain script instead of a module.

## 1.0.3

- Button icons and labels are optically centred: icons with empty space at their sides (like the water drop) no longer push the label off centre.

## 1.0.2

- New theme `bubble` ("Match Bubble Card"): uses Bubble Card's background color (`--bubble-main-background-color`, else the theme's `secondary-background-color`), so the card matches Bubble Cards next to it.
- Smart controls (`smart_controls`, on by default): the control row shows only what makes sense now. Docked: hidden when you have routines (else just Start). Cleaning: Pause and Dock. Paused: Resume and Dock. Returning: Resume and Pause. Buttons with other actions always show; set `smart_controls: false` for the old fixed row.
- Last cleaning and mop drying moved into the status panel ("Last clean yesterday · Mop · 42 min" and a "Mop drying" chip), so the card is just header, panel and buttons.

## 1.0.1

- Fix: with "follow HA theme", accent text looked dull on dark themes that don't tell HA they are dark (many custom themes). The card now checks the theme's real text color.
- Fix: a mopping run in which the robot goes back to the dock to wash the mop (or recharge) counted as several short runs, so "Last cleaning" showed only the last part. Runs that start again within 20 minutes are now one run, and the integration's own last clean start/end sensors are used when there are any.
- New `panel` option: `accent` (default) or `neutral` for a grey status panel.
- The Last cleaning and Mop drying icons are grey instead of the accent color.
- "Add button" under controls starts with an empty button instead of a stop button.

## 1.0.0

- First version: a status panel (charging, cleaning with time and area, returning, error) with a battery bar, your own routine buttons, start/pause/dock controls, last cleaning, mop drying and an optional cleaning history.
- Works with any `vacuum` entity. Battery, status, last clean, cleaning time/area and mop drying sensors are found automatically (Roborock and similar), or set them yourself.
- The last routine pressed shows as the current and last mode, read from the buttons' own history: no helpers needed.
- Themes: follow Home Assistant (light or dark), black or white; accent color picker; rounded or pill shape.
