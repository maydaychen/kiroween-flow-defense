# Design Document: DDoS Bastion 2D Platformer & Dual-Genre Kernel

## Overview

The Kernel gains a second mode beside `grid-flow`. Both modes share `computeActualDamage` and the validation helpers in `validate-map.ts`, and nothing else. `apps/ddos-bastion` drives the action mode only through public commands and draws Action_State each frame.

## Kernel modules (`packages/flow-defense-core/src/`)

| File | Responsibility |
| --- | --- |
| `action-blueprint-types.ts` | `ActionWorldBlueprint`, `ActionPhysicsBlueprint` (incl. optional jump/stomp/pit tuning), skill, enemy, spawn, and pickup specs. |
| `action-types.ts` | `ActionCommand`, `ActionEvent`, `ActionState`, and runtime entity types; re-exports the blueprint types. |
| `action-validator.ts` | Root, physics, goal, platforms, spawn safety, fall-speed tunneling bound, and skills. |
| `action-validate-entities.ts` | Enemy types (including `weakTag` / `resistTag`), enemy spawns, pickups, and world-bounds checks. |
| `action-sim.ts` | `createActionSimulation` (validates once, computes initial `grounded`), `applyActionCommand`, `stepActionSimulation` with `MAX_ACTION_SUBSTEP_MS = 16`. |
| `action-physics.ts` | Hero movement, jump-cut / apex-hang / fall gravity, platform resolution, safe-point recording, and pit-fall damage + respawn. |
| `action-contacts.ts` | Enemy and player damage, knockback, and stomp contacts (bosses included). |
| `action-enemy-attacks.ts` | Projectile spawning, turret `350 ms` windup, and boss phase 2 (speed `x1.28`, three-bolt fan). |
| `action-enemies.ts` | Enemy movement (`patrol`, `charger`), boss engagement, fallen-enemy cleanup, and `JUMP_TO_BOSS`. |
| `action-skills.ts` | `dash_shield`, `slow_nova`, `pierce_beam`, `homing_volley`, cooldowns, and projectiles. |

### Key decisions

- **Immutability**: every command and step clones state (`cloneActionState`); rejected commands return the input state unchanged.
- **Anti-tunneling**: with `16 ms` substeps, a fall can skip a platform only when `maxFallSpeed * 0.016 >= 44 + platformHeight`. The validator rejects that instead of adding swept collision.
- **Spawn safety**: the validator requires the spawn hitbox inside the world, off every platform, and above ground. A spawn resting on a platform starts grounded.
- **Stomp resets jumps**: `jumpsUsed = 0` after a stomp gives Mario-style chained bounces. Bosses can be stomped too (`16 px` tolerance); the bounce lifts the Hero clear so a stomp never also costs contact damage.
- **Pit respawn**: a fall costs `pitFallDamage` (default `25`) and respawns the Hero at the last safe point with `1200 ms` invulnerability; only a fall that empties integrity ends the run with `pit_fall`.
- **Knockback lock**: hurt knockback ignores movement input for `knockbackRemainingMs = 140`, a dedicated timer, so respawn invulnerability never freezes input.
- **Boss safety net**: a boss that falls out of the world is returned to the nearest arena platform. Fallen non-boss enemies are removed.
- **`JUMP_TO_BOSS`**: kept as a showcase command for the Boss Arena Demo; scripted tests never use it.

## App modules (`apps/ddos-bastion/src/`)

| File | Responsibility |
| --- | --- |
| `game.ts` | View model around Action_State: feed, effects, camera, zones, and command dispatch. `castSkill` returns `false` while halted. WAF beam length comes from the skill `range`. |
| `controls.ts` | `handleSkillKey` (ignores `repeat`, blocks casts while halted) and `createRetryGuard` (`350 ms` grace, focus after jump release). |
| `main.ts` | Boot, keyboard state, Blueprint Lab wiring, and the animation loop. |
| `hud.ts` | Top bar, skill dock, Syslog, intel bar, and Run_Overlay with the retry guard. |
| `renderer.ts` | Canvas 2D world, enemies, projectiles, Elastic Pool drones on live homing projectiles, and upgrade bursts. |
| `studio.ts` | Blueprint Lab: kernel-only validation; `Validate & Apply` and `Boss Arena Demo` both require valid editor JSON. |

## Power (`power/scripts/`)

- `validate-blueprint.mjs`: `grid-flow` validation and balance, mode dispatch, and the CLI.
- `validate-action.mjs`: `side-scroll-2d` validation (mirrors the Kernel), `analyzeActionBalance` (warns at `>= 90%` or `> 100%` of the reachable budget), and CLI formatting.
- `validate-shared.mjs`: shared predicates.
- `mcp-server.mjs`: reports `mode: "unknown"` for unrecognized modes.

## Testing strategy

- `packages/flow-defense-core/tests/action.test.ts`: unit tests for physics, stomp, skills, validation (including `weakTag: 99`, `enemies[0].x = 99999`, spawn safety, and fall speed), initial grounding, pit-fall damage, fallen-enemy cleanup, and a `fast-check` command/tick invariant property.
- `tests/apps/bastion-platformer.test.ts`: app view model, camera PBT, keyboard repeat and pause guards, retry guard, and the scripted full-level playthrough (`tests/apps/bastion-playthrough.ts`), which reads state and issues only public commands.
- `tests/apps/power-parity.test.ts`: Kernel vs Power `valid` parity over the shipped blueprint, the action template, and their mutations.
- `power/scripts/self-test.mjs`: manifest checks and MCP stdio round trips for both modes, including the new rejections and `mode: "unknown"`.
