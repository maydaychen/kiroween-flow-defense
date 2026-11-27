/// <reference types="vite/client" />
import { validateBlueprint, type WorldBlueprint } from "@kiroween/flow-defense-core";
import "./styles.css";
import rawBlueprint from "./blueprint.json";
import { CRYPT_AUDIO, createAudio, type AudioEngine } from "./audio";
import { CRYPT_SAMPLES } from "./audio-samples";
import { createGame, pointerToCell, type Game } from "./game";
import { createHud, showBlueprintErrors, type Hud } from "./hud";
import { isEditableTarget, isInteractiveTarget, isOneShotAction, resolveShortcut } from "./input";
import { recordVictory } from "./records";
import { createRenderer, type Renderer } from "./renderer";
import { scheduleIdleUpgradeWarmup, warmUpgradeAssets } from "./sprite-assets";
import { BOSS_DEMO_PLACEMENTS, buildBossDemoBlueprint, createBlueprintStudio, isBossDemoLaunch } from "./studio";

interface Session {
  game: ReturnType<typeof createGame>;
  audio: AudioEngine;
  hud: Hud;
  renderer: Renderer;
  leftDown: boolean;
  /** Victory already merged into the best records for this run. */
  recorded: boolean;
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
    const audio = createAudio(CRYPT_AUDIO, blueprint, CRYPT_SAMPLES);
    if (wasMuted) audio.setMuted(true);

    const hud = createHud(root!, blueprint, {
      arm: (index) => game.armBuild(index),
      startWave: () => game.startWave(),
      setSpeed: (sp) => game.setSpeed(sp),
      openBlueprint: () => studio.open(blueprint),
      toggleMute: () => {
        if (!audio.muted && !audio.running) {
          audio.unlock();
        } else {
          audio.setMuted(!audio.muted);
          if (!audio.muted) audio.unlock();
        }
        hud.setMuted(audio.muted, !audio.running);
      },
      setTargeting: (mode) => game.setTargeting(mode),
      upgrade: () => game.upgradeSelected(),
      sell: () => game.sellSelected(),
      retry: () => {
        s.recorded = false;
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

    const renderer = createRenderer(hud.canvas, hud.stage);
    const s: Session = { game, audio, hud, renderer, leftDown: false, recorded: false };
    session = s;

    // Try to start audio right away. Browsers that block autoplay keep the context suspended and the HUD shows "enable sound".
    if (!wasMuted) audio.unlock();
    hud.setMuted(audio.muted, !audio.running);
    if (opts?.bossDemo) {
      // The demo deploys upgraded towers right away, so their evolved sprites cannot wait for idle time.
      warmUpgradeAssets();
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
    // Right-click cancels the armed tower or the inspected one instead of opening the browser menu.
    hud.canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      game.clearSelection();
    });
    hud.canvas.addEventListener("pointercancel", () => {
      s.leftDown = false;
      game.pointerCancel();
    });
  }

  // `?demo=boss` deep-links straight into the Boss Wave 5 Demo. Audio unlocks at once when the browser allows it.
  if (isBossDemoLaunch(window.location.search)) mountWorld(buildBossDemoBlueprint(defaultBlueprint), { bossDemo: true });
  else mountWorld(defaultBlueprint);

  window.addEventListener("blur", () => {
    if (!session) return;
    session.leftDown = false;
    session.game.pointerCancel();
  });

  // Any user gesture retries a suspended or interrupted context. The mute button handles its own clicks.
  const isMuteButton = (target: EventTarget | null): boolean => target instanceof Element && target.closest("button.mute") !== null;
  const unlock = (e?: Event): void => {
    if (!session || session.audio.muted || session.audio.running || (e && isMuteButton(e.target))) return;
    session.audio.unlock();
    session.hud.setMuted(session.audio.muted, !session.audio.running);
  };
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("pointerup", unlock, true);
  window.addEventListener("click", unlock, true);
  window.addEventListener("touchend", unlock, true);
  window.addEventListener("keydown", unlock, true);

  window.addEventListener("keydown", (e) => {
    if (!session || studio.isOpen() || isEditableTarget(e.target)) return;
    const phase = session.game.view.sim.phase;
    const ctx = {
      interactiveFocus: isInteractiveTarget(e.target),
      overlayOpen: phase === "victory" || phase === "defeat"
    };
    if (e.repeat) {
      // Held U / S / T / Space never re-fire; still swallow the browser default (page scroll) for held Space/Delete.
      const held = resolveShortcut({ key: e.key, code: e.code, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey }, ctx);
      if (held && isOneShotAction(held)) {
        if (held.type === "start" || held.type === "sell") e.preventDefault();
        return;
      }
    }
    const action = resolveShortcut(e, ctx);
    if (!action) return;
    const game = session.game;
    switch (action.type) {
      case "cancel": game.clearSelection(); break;
      case "arm": game.armBuild(action.index); break;
      case "start": e.preventDefault(); game.startWave(); break;
      case "upgrade": game.upgradeSelected(); break;
      case "sell": e.preventDefault(); game.sellSelected(); break;
      case "cycleTarget": game.cycleTargeting(); break;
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
      session.audio.handle(events, session.game.view.nodeNames, session.game.view.sim.nodes);
      session.renderer.observe(events, session.game.view, ts);
      session.renderer.render(session.game.view, ts);
      session.hud.update(session.game.view, session.game.inspect());
      // Cached setter: no DOM write unless the mute/locked state changed (e.g. an async resume() finished).
      session.hud.setMuted(session.audio.muted, !session.audio.running);
      // First frame is on screen: load the Lv.2 / Lv.3 sprites in idle batches (schedules only once).
      scheduleIdleUpgradeWarmup();
      const sim = session.game.view.sim;
      if (sim.phase === "victory" && !session.recorded) {
        session.recorded = true;
        session.hud.setRecord(recordVictory(sim.blueprint.id, sim.score, sim.totalElapsedMs));
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

boot();
