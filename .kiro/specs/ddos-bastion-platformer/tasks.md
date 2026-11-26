# Implementation Plan: DDoS Bastion 2D Platformer & Dual-Genre Kernel

## Overview

Add the `side-scroll-2d` mode to the Kernel, rebuild `apps/ddos-bastion` on it, extend the Power, and harden runtime, validation, and docs. `pnpm check && pnpm build:site` passes at the end. `apps/crypt-warden` is not modified.

## Tasks

- [x] 1. Kernel action mode
  - [x] 1.1 Add `action-types.ts`, `action-sim.ts`, `action-physics.ts`, `action-enemies.ts`, `action-skills.ts`, and export them from `index.ts`
  - [x] 1.2 Add `getSkillUpgradeCost` / `getSkillDamage` and share `computeActualDamage` in `combat.ts`
  - [x] 1.3 Compute initial `player.grounded` at creation; report the integrity actually lost on pit fall; remove fallen non-boss enemies; drop the unreachable boss-revive branch in `JUMP_TO_BOSS`
  - _Requirements: 1.1-1.9_

- [x] 2. Action_Blueprint validation
  - [x] 2.1 Add `action-validator.ts` and `action-validate-entities.ts` (each <= 250 lines)
  - [x] 2.2 Validate `weakTag` / `resistTag`, spawn bounds and safety, enemy and pickup bounds, and the `maxFallSpeed` tunneling bound
  - [x]* 2.3 Add Kernel tests for `weakTag: 99`, `enemies[0].x = 99999`, spawn safety, and fall speed
  - _Requirements: 2.1-2.5_

- [x] 3. DDoS Bastion app
  - [x] 3.1 Ship the `3600x640` three-zone `src/blueprint.json` and the side-scrolling renderer, HUD, audio, Blueprint Lab, Boss Arena Demo, and SRE Postmortem
  - [x] 3.2 Add `controls.ts`: ignore digit `repeat`, block casts while halted, and a `350 ms` Retry guard with focus deferred until the jump key is released
  - [x] 3.3 Derive the WAF beam length from the skill `range`; draw Elastic Pool drones from live homing projectiles
  - [x] 3.4 Remove the studio-only tag checks; disable `Boss Arena Demo` while the editor JSON is invalid
  - [x]* 3.5 Add keyboard, pause, retry-guard, and scripted full-level playthrough tests
  - _Requirements: 3.1-3.6, 4.1-4.3_

- [x] 4. Power
  - [x] 4.1 Split `side-scroll-2d` logic into `validate-action.mjs` and shared helpers into `validate-shared.mjs` (every script < 500 lines, Node.js built-ins only)
  - [x] 4.2 Report `mode: "unknown"` from `inspect_app_contract`; warn when full upgrade cost approaches or exceeds the run budget
  - [x] 4.3 Add `templates/action-blueprint.template.json` and update `SKILL.md`
  - [x]* 4.4 Extend `self-test.mjs`; add `tests/apps/power-parity.test.ts`
  - _Requirements: 2.6, 5.1-5.4_

- [x] 5. Documentation
  - [x] 5.1 Update `.kiro/steering/structure.md` and `.kiro/steering/tech.md` (stomp resets `jumpsUsed`, `JUMP_TO_BOSS` is a demo command)
  - [x] 5.2 Rewrite the DDoS Bastion sections of `docs/MANUAL_QA.md` and `docs/KIRO_PLAYBOOK.md`
  - [x] 5.3 Correct the `README.md` audio description (jump and stomp are procedural synth cues)
  - _Requirements: 5.5_

- [x] 6. Checkpoint
  - Run `pnpm check && pnpm build:site` and confirm the line limits with `wc -l`
