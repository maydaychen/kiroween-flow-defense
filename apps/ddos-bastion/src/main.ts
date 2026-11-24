/// <reference types="vite/client" />
import { validateBlueprint, type WorldBlueprint } from "@kiroween/flow-defense-core";
import "./styles.css";
import rawBlueprint from "./blueprint.json";
import { BASTION_AUDIO, createAudio, type AudioEngine } from "./audio";
import { BASTION_SAMPLES } from "./audio-samples";
import { createGame, pointerToCell, type Game } from "./game";
import { createHud, showBlueprintErrors, type Hud } from "./hud";
import { createRenderer, type Renderer } from "./renderer";
import { BOSS_DEMO_PLACEMENTS, createBlueprintStudio } from "./studio";

interface Session {
  game: ReturnType<typeof createGame>;
  audio: AudioEngine;
  hud: Hud;
  renderer: Renderer;
  leftDown: boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (target as HTMLElement).isContentEditable;
}

/** Places the Boss Demo preset defenses on a fresh simulation. */
function deployBossDemo(game: Game): void {
  for (const p of BOSS_DEMO_PLACEMENTS) {
    game.dispatch({ type: "PLACE_NODE", blueprintId: p.blueprintId, x: p.x, y: p.y });
    if (p.upgrade) {
      const placed = game.view.sim.nodes.find((n) => n.x === p.x && n.y === p.y);
      if (placed) game.dispatch({ type: "UPGRADE_NODE", nodeId: placed.id });
    }
  }
}

function boot(): void {
  const root = document.getElementById("app");
  if (!root) return;

  const defaultBlueprint = rawBlueprint as unknown as WorldBlueprint;
  const validation = validateBlueprint(defaultBlueprint);
  if (!validation.valid) {
    showBlueprintErrors(root, validation.issues);
    return;
  }

  let session: Session | null = null;
  const studio = createBlueprintStudio(defaultBlueprint, {
    onApply: (bp) => mountWorld(bp, { unlockAudio: true }),
    onBossDemo: (bp) => mountWorld(bp, { bossDemo: true, unlockAudio: true })
  });

  function mountWorld(blueprint: WorldBlueprint, opts?: { bossDemo?: boolean; unlockAudio?: boolean }): void {
    const check = validateBlueprint(blueprint);
    if (!check.valid) {
      showBlueprintErrors(root!, check.issues);
      return;
    }

    const wasMuted = session?.audio.muted ?? false;
    session?.audio.close();

    const game = createGame(blueprint);
    const audio = createAudio(BASTION_AUDIO, blueprint, BASTION_SAMPLES);
    if (wasMuted) audio.setMuted(true);

    const hud = createHud(root!, blueprint, {
      arm: (index) => game.armBuild(index),
      startWave: () => game.startWave(),
      setSpeed: (sp) => game.setSpeed(sp),
      openBlueprint: () => studio.open(blueprint),
      toggleMute: () => {
        audio.setMuted(!audio.muted);
        hud.setMuted(audio.muted);
      },
      setTargeting: (mode) => game.setTargeting(mode),
      upgrade: () => game.upgradeSelected(),
      sell: () => game.sellSelected(),
      retry: () => {
        s.renderer.reset();
        audio.resetRun();
        hud.resetRun();
        game.retry();
        if (opts?.bossDemo) {
          deployBossDemo(game);
          game.startWave();
        }
      }
    });
    if (wasMuted) hud.setMuted(true);

    const renderer = createRenderer(hud.canvas, hud.stage);
    const s: Session = { game, audio, hud, renderer, leftDown: false };
    session = s;

    // Studio buttons are click handlers, so unlocking here lets the demo play sound immediately.
    if (opts?.unlockAudio && !wasMuted) audio.unlock();
    if (opts?.bossDemo) {
      deployBossDemo(game);
      game.startWave();
    }

    const { width, height } = blueprint.map;
    const cellAt = (e: PointerEvent) => {
      const rect = hud.canvas.getBoundingClientRect();
      return pointerToCell(renderer.layout, e.clientX - rect.left, e.clientY - rect.top, width, height);
    };

    hud.canvas.addEventListener("pointermove", (e) => {
      if (s.leftDown && (e.buttons & 1) === 0) {
        s.leftDown = false;
        game.pointerCancel();
      }
      game.hover(cellAt(e));
    });
    hud.canvas.addEventListener("pointerleave", () => game.hover(null));
    hud.canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) {
        if (s.leftDown) {
          s.leftDown = false;
          game.pointerCancel();
        }
        return;
      }
      s.leftDown = true;
      const cell = cellAt(e);
      game.hover(cell);
      game.pointerDown(cell);
    });
    hud.canvas.addEventListener("pointerup", (e) => {
      if (e.button !== 0) {
        if (s.leftDown) {
          s.leftDown = false;
          game.pointerCancel();
        }
        return;
      }
      s.leftDown = false;
      game.pointerUp(cellAt(e));
      if (e.pointerType !== "mouse") game.hover(null);
    });
    hud.canvas.addEventListener("pointercancel", () => {
      s.leftDown = false;
      game.pointerCancel();
    });
  }

  mountWorld(defaultBlueprint);

  window.addEventListener("blur", () => {
    if (!session) return;
    session.leftDown = false;
    session.game.pointerCancel();
  });

  // The first user gesture unlocks audio; later gestures retry a suspended context.
  const unlock = (): void => session?.audio.unlock();
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("pointerup", unlock, true);
  window.addEventListener("keydown", unlock, true);

  window.addEventListener("keydown", (e) => {
    if (!session || studio.isOpen() || e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e.target)) return;
    if (e.key === "Escape") {
      session.game.clearSelection();
    } else if (e.key >= "1" && e.key <= "4") {
      session.game.armBuild(Number(e.key));
    }
  });

  let last = -1;
  const frame = (ts: number): void => {
    const delta = last < 0 ? 0 : ts - last;
    last = ts;
    if (session) {
      // The Blueprint Lab modal pauses time without touching view.speed.
      if (!studio.isOpen()) session.game.tick(delta);
      const events = session.game.drainEvents();
      session.audio.beginFrame();
      // Every drained event reaches the sound engine once, so wave_cleared plays its cue.
      session.audio.handle(events, session.game.view.nodeNames, session.game.view.sim.nodes);
      session.renderer.observe(events, session.game.view, ts);
      session.renderer.render(session.game.view, ts);
      session.hud.update(session.game.view, session.game.inspect());
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

boot();
