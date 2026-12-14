# Changelog

This project uses [semantic versioning](https://semver.org/). Each version is a git tag (`vX.Y.Z`) with a GitHub release, which is what HACS uses to offer updates.

## 1.0.0

- First version: a status panel (charging, cleaning with time and area, returning, error) with a battery bar, your own routine buttons, start/pause/dock controls, last cleaning, mop drying and an optional cleaning history.
- Works with any `vacuum` entity. Battery, status, last clean, cleaning time/area and mop drying sensors are found automatically (Roborock and similar), or set them yourself.
- The last routine pressed shows as the current and last mode, read from the buttons' own history: no helpers needed.
- Themes: follow Home Assistant (light or dark), black or white; accent color picker; rounded or pill shape.
