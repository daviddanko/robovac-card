# Robovac Card

A Home Assistant card for robot vacuums. It shows what the vacuum is doing right now, your own routine buttons, start/pause/dock, when it last cleaned and with which routine, how long the mop has left to dry, and optionally a history of recent cleanings. Pick your vacuum and you're done: no helpers, templates or other custom cards needed.

<img src="https://raw.githubusercontent.com/daviddanko/robovac-card/main/images/screenshot.png" alt="Robovac Card" width="400">

## Installation

**HACS:** HACS → ⋮ → **Custom repositories** → add this repo's URL as type **Dashboard**. Then download **Robovac Card** and reload the browser.

**Manual:** copy `dist/robovac-card.js` to `<config>/www/` and add `/local/robovac-card.js` as a **JavaScript module** under Settings → Dashboards → ⋮ → **Resources**.

## Configuration

Add it from the dashboard editor (search "Robovac card"), or in YAML:

```yaml
type: custom:robovac-card
entity: vacuum.roborock_qrevo_edge
routines:
  - name: Vacuum
    icon: mdi:robot-vacuum
    entity: button.roborock_qrevo_edge_vacuum
  - name: Mop
    icon: mdi:water-outline
    entity: button.roborock_qrevo_edge_mop
  - name: Kitchen
    icon: mdi:silverware-fork-knife
    entity: button.roborock_qrevo_edge_kitchen
```

| Option            | Default            | Description                                                  |
|-------------------|--------------------|--------------------------------------------------------------|
| `entity`          | **required**       | The `vacuum` entity                                          |
| `title`           | the vacuum's name  | Card header                                                  |
| `theme`           | `auto`             | `auto` follows your HA theme (light or dark). `bubble` uses Bubble Card's background so it sits flush with Bubble Cards. Fixed looks: `black`, `white` |
| `accent`          | `#4FC3F7`          | Accent color (any CSS color; the editor has a color picker)  |
| `shape`           | `rounded`          | `rounded` or `pill`                                          |
| `colors`          | `icons`            | `icons`: grey surfaces, the accent color on icons. `minimal`: grey everywhere. `full`: accent-colored status panel and pills |
| `routines`        | none               | Buttons on the first row (see below)                         |
| `controls`        | Resume, Pause, Dock | Buttons on the second row; `[]` hides it                    |
| `show_alerts`     | `false`            | Chips in the status panel when the filter, brushes or sensors need replacing soon, the dock reports a problem (e.g. water tank empty) or the robot is out of water |
| `smart_controls`  | `true`             | Show only the controls that make sense now: none while docked (if you have routines), Pause and Dock while cleaning, Resume and Dock while paused. Buttons with other actions always show |
| `show_last_clean` | `true`             | "Last clean yesterday · Mop · 42 min" in the status panel    |
| `show_drying`     | `true`             | Mop drying time left in the status panel, only while drying  |
| `show_title`      | `true`             | Card header with the title. With `false` the card starts with the status panel, and the fan speed moves into the panel label |
| `show_fan_speed`  | `true`             | Fan speed while cleaning (in the header, or the panel label without a title) |
| `show_history`    | `false`            | Recent cleanings grouped by day                              |
| `hours_to_show`   | `168`              | How far back the history looks                               |
| `max_items`       | `10`               | Most cleanings in the history                                |

### Buttons

Each routine or control button takes a `name`, an `icon`, and what to run:

- `entity`: a `button`, `input_button`, `script`, `scene` or `automation` to run (a `switch` toggles).
- or `action`, like `vacuum.start` or `script.clean_kitchen`, with optional `data` and `target`. `vacuum.*` actions target the card's vacuum unless you give a `target`.

The last routine **button** pressed (by its `entity`) is shown as the current mode while cleaning and in "Last cleaning". This uses the button entities' own history, so no `input_text` or automation is needed.

### Sensors

Many integrations (Roborock, for example) put battery, status, errors, last clean, cleaning time and area, the dock's mop drying time and maintenance in separate sensors. The card finds them on its own. If it picks the wrong one, set it yourself: `battery_entity`, `status_entity`, `vacuum_error_entity`, `last_clean_end_entity`, `cleaning_time_entity`, `cleaning_area_entity`, `drying_entity`, `main_brush_entity`, `side_brush_entity`, `filter_entity`, `sensors_entity`, `dock_error_entity`, `water_shortage_entity`.

When the robot reports an error, the status panel shows its message, for example "Main brush jammed". Without any of them the card still works from the vacuum entity and its history.

Tap the header or the status panel for the vacuum's details. To preview the card without Home Assistant, open `preview.html` in a browser.
