# Requirements Document: DDoS Bastion 2D Platformer & Dual-Genre Kernel

## Introduction

Extend `@kiroween/flow-defense-core` (the Kernel) with a second, domain-neutral simulation mode, `side-scroll-2d`, and rebuild `apps/ddos-bastion` on it as a 3 AM Cloud NOC 2D side-scrolling action platformer. `apps/crypt-warden` keeps the existing `grid-flow` tower defense mode unchanged. The Power (`power/`) validates and balances both modes.

## Glossary

- **Action_Blueprint**: an `ActionWorldBlueprint` JSON object with `mode: "side-scroll-2d"`.
- **Action_State**: the immutable `ActionState` returned by the Kernel.
- **Hero**: the player body, a `34x44` AABB.
- **Substep**: one fixed physics step of at most `16 ms`.
- **Run_Overlay**: the victory/defeat sheet with the 3 AM SRE Postmortem.

## Requirements

### Requirement 1: Domain-neutral action kernel

**User Story:** As a developer, I want a pure action simulation in the Kernel, so that any app can build a platformer without duplicating physics.

1. THE Kernel SHALL export `createActionSimulation`, `applyActionCommand`, `stepActionSimulation`, `validateActionBlueprint`, `getSkillUpgradeCost`, and `getSkillDamage`, and SHALL share `computeActualDamage` with `grid-flow`.
2. THE Kernel SHALL accept the commands `START_RUN`, `SET_INPUT`, `CAST_SKILL`, `UPGRADE_SKILL`, and `JUMP_TO_BOSS`, where `JUMP_TO_BOSS` is a demo/showcase shortcut.
3. WHEN `stepActionSimulation` advances time, THE Kernel SHALL use Substeps of at most `16 ms` with AABB collisions, coyote time, jump buffer, and `maxJumps` multi-jump.
4. WHEN the Hero lands on a non-boss enemy from above, THE Kernel SHALL apply `stomp` damage, bounce the Hero, and reset `jumpsUsed` to `0`.
5. WHILE a boss enemy is alive, THE Kernel SHALL NOT grant victory on goal contact.
6. WHEN the Hero falls below the world, THE Kernel SHALL emit `player_damaged` with the integrity actually lost, then `defeat` with reason `pit_fall`.
7. WHEN the spawn rests exactly on a platform top, THE Kernel SHALL create the Hero grounded so the first step emits no `player_landed`.
8. WHEN a non-boss enemy falls below `worldHeight`, THE Kernel SHALL remove it.
9. THE Kernel SHALL contain no DOM, Canvas, audio, or domain words, and every `src/*.ts` file SHALL stay at most 250 lines.

### Requirement 2: Action_Blueprint validation

**User Story:** As a level designer, I want invalid or unsafe blueprints rejected at load, so that a broken world never boots.

1. THE Kernel SHALL reject Action_Blueprints with invalid metadata, mode, resources, physics, goal, platforms, skills, enemy types, enemy spawns, or pickups, reporting `code`, `path`, and `message` per issue.
2. THE Kernel SHALL reject a spawn whose Hero hitbox leaves `[0, worldWidth - 34] x [0, worldHeight - 44]`, overlaps a platform, or has no platform below it.
3. THE Kernel SHALL reject `enemies[i]` and `pickups[i]` positions outside `[0, worldWidth] x [0, worldHeight]`.
4. THE Kernel SHALL reject `weakTag` or `resistTag` values that are set but are not non-empty strings.
5. THE Kernel SHALL reject `maxFallSpeed` when `maxFallSpeed * 0.016 >= 44 + minPlatformHeight`.
6. THE Power's `validate_world_blueprint` SHALL return the same `valid` boolean as the Kernel for every Action_Blueprint.

### Requirement 3: Playable DDoS Bastion platformer

**User Story:** As a player, I want to run, jump, stomp, and cast cloud skills through three NOC zones, so that I can defeat the SYN Flood Tsunami and stabilize the Origin Core.

1. THE app SHALL boot straight into a playable `3600x640` three-zone level with zero login and zero backend.
2. THE app SHALL map `A`/`D`/Arrows to movement, `Space`/`W`/`Up` to jump, `1`-`4` to casts, and `Shift+1`-`4` to upgrades.
3. WHEN a digit key event has `repeat: true`, THE app SHALL ignore it.
4. WHILE the speed is `HALT`, THE app SHALL ignore skill casts.
5. THE app SHALL render every skill effect from Action_State: the WAF beam length from the skill `range`, and Elastic Pool drones from live homing projectiles.
6. THE shipped Action_Blueprint SHALL be winnable from spawn to goal, through all three zones and the boss, using only `START_RUN`, `SET_INPUT`, `CAST_SKILL`, and `UPGRADE_SKILL`.

### Requirement 4: Run_Overlay and Blueprint Lab safety

**User Story:** As a player, I want the Postmortem to stay on screen after a run ends, and the Blueprint Lab to never run a world I did not intend.

1. WHEN the Run_Overlay opens, THE app SHALL ignore Retry activation for `350 ms`.
2. WHILE the jump key is held, THE app SHALL NOT focus Retry.
3. WHILE the Blueprint Lab editor holds invalid JSON, THE app SHALL disable both `Validate & Apply` and `Boss Arena Demo`.

### Requirement 5: Power and documentation

**User Story:** As a Kiro user, I want the Power and docs to describe both genres accurately.

1. EVERY `power/scripts/*.mjs` file SHALL stay under 500 lines and use Node.js built-ins only, with `side-scroll-2d` logic in `validate-action.mjs`.
2. WHEN `inspect_app_contract` reads an unrecognized `mode`, THE Power SHALL report `mode: "unknown"`.
3. WHEN full skill upgrade cost approaches or exceeds the reachable run budget, `analyze_wave_balance` SHALL add a warning.
4. THE `summon-defense-app` skill SHALL ship starter templates for both modes.
5. Steering, `docs/MANUAL_QA.md`, `docs/KIRO_PLAYBOOK.md`, and `README.md` SHALL describe DDoS Bastion as `side-scroll-2d`.
