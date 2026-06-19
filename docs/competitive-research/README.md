# Competitive Research

This folder stores local snapshots and product analysis for catering competitors.

## Snapshot Tool

`monolith` is stored locally:

```powershell
.\.tools\monolith\monolith.exe --version
```

Current version:

```text
monolith 2.10.1
```

## Refresh Snapshots

Run from the repository root:

```powershell
.\.tools\monolith\monolith.exe -o docs\competitive-research\snapshots\gulevich-boxes.html https://gulevich-catering.ru/boxes
.\.tools\monolith\monolith.exe -o docs\competitive-research\snapshots\koza-box.html https://koza.family/koza-box/
.\.tools\monolith\monolith.exe -o docs\competitive-research\snapshots\probrunch-brunchbox.html https://probrunch-saint-petersburg.ru/brunchbox
```

## Output

- `box-competitor-matrix.md`: matrix of competitor UX, offer logic, CTAs and recommended BismiTech changes.
- `snapshots/*.html`: single-file HTML snapshots captured with `monolith`.
