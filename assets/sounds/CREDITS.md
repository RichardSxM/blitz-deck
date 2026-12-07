# Sound credits

Every file here is CC0 (public domain dedication, https://creativecommons.org/publicdomain/zero/1.0/). Spec 0012, AC-18: a Jest test (`src/services/audio/__tests__/credits.test.ts`) fails if a file in `sfx/` or `music/` is missing from this table, listed here but missing on disk, or not CC0.

The SFX are made in house: `scripts/synth-sfx.py` synthesizes every one from code (standard library Python, no samples), in one shared palette so the set sounds like one game. The Blitz Deck project dedicates them to the public domain under CC0. To change a sound, edit its `cue_*` function and run `python3 scripts/synth-sfx.py --only <cue id>`. The script writes WAV (mono, 44.1 kHz, 16 bit), trims each file to its length cap with short edge fades, matches loudness, and caps peaks at −1 dBFS. `bomb.fuse` has its tail crossfaded into its head so it loops without a seam.

The two music loops are made in house the same way: `scripts/synth-music.py` builds them from the SFX palette (same key, same instruments), folds each loop's tail onto its head so it loops without a seam, and encodes AAC with macOS `afconvert` (128 kbps, stereo, 44.1 kHz). Run `python3 scripts/synth-music.py --only <menu|match>` to render one again.

These replace the earlier Kenney CC0 shortlist (2026-12-05), which sounded too retro for the neon look.

| File | Source file | Pack | Author | License | URL |
|---|---|---|---|---|---|
| sfx/deal.wav | `cue_deal` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/card.play.wav | `cue_card_play` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/chain.2.wav | `cue_chain2` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/chain.3.wav | `cue_chain3` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/chain.4.wav | `cue_chain4` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/card.draw.wav | `cue_card_draw` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/wild.color.wav | `cue_wild_color` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/reverse.wav | `cue_reverse` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/skip.wav | `cue_skip` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/turn.you.wav | `cue_turn_you` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/reshuffle.wav | `cue_reshuffle` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/penalty.stack.wav | `cue_penalty_stack` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/penalty.bounce.wav | `cue_penalty_bounce` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/penalty.hit.wav | `cue_penalty_hit` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/shield.down.wav | `cue_shield_down` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/blitz.call.wav | `cue_blitz_call` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/blitz.miss.wav | `cue_blitz_miss` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/power.armed.wav | `cue_power_armed` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/power.freeze.wav | `cue_power_freeze` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/power.wildfire.wav | `cue_power_wildfire` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/power.steal.wav | `cue_power_steal` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/power.shield.wav | `cue_power_shield` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/slam.ready.wav | `cue_slam_ready` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/slam.win.wav | `cue_slam_win` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/slam.thud.wav | `cue_slam_thud` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/clock.buzzer.wav | `cue_clock_buzzer` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/clock.kept.wav | `cue_clock_kept` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/clock.tick.wav | `cue_clock_tick` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/bomb.lit.wav | `cue_bomb_lit` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/bomb.fuse.wav | `cue_bomb_fuse` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/bomb.pass.wav | `cue_bomb_pass` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/bomb.tick.wav | `cue_bomb_tick` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/bomb.blast.wav | `cue_bomb_blast` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/match.win.wav | `cue_match_win` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/match.lose.wav | `cue_match_lose` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/ui.tap.wav | `cue_ui_tap` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/ui.go.wav | `cue_ui_go` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/tutorial.step.wav | `cue_tutorial_step` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/progress.levelUp.wav | `cue_progress_level_up` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| sfx/progress.unlock.wav | `cue_progress_unlock` in scripts/synth-sfx.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| music/menu.m4a | `menu` in scripts/synth-music.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
| music/match.m4a | `match` in scripts/synth-music.py | Blitz Deck synth set | Blitz Deck | CC0 | https://creativecommons.org/publicdomain/zero/1.0/ |
