# RMVA Ruby Definitions — Vendored Snapshot

Source: https://github.com/your-org/RGSS-Godot
Branch: rgss-godot
Commit: 594bcaf
Snapshot date: 2026-06-15

## What is vendored
- `rpg/*.rb` — 45 RGSS/rpg/*.rb files
- `type_check_util.rb` — pure utility

## What is NOT vendored
- `table.rb`, `tone.rb`, `color.rb`, `rect.rb` — live in `RGSS/` at repo root and will receive pure variants in T11
- All RGSS runtime scripts (kernel, graphics, audio, etc.) — runtime-only

## Re-sync instructions
Copy RGSS/rpg/*.rb and type_check_util.rb from RGSS-Godot branch HEAD.
