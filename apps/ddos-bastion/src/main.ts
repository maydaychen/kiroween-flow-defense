/// <reference types="vite/client" />
import { validateActionBlueprint, type ActionWorldBlueprint } from "@kiroween/flow-defense-core";
import "./styles.css";
import rawBlueprint from "./blueprint.json";
import { BASTION_AUDIO, createAudio, type AudioEngine } from "./audio";
import { BASTION_SAMPLES } from "./audio-samples";
import { createGame } from "./game";
import { createHud, showBlueprintErrors, type Hud } from "./hud";
import { createRenderer, type Renderer } from "./renderer";
import { createBlueprintStudio } from "./studio";

interface Session {
  game: ReturnType<typeof createGame>;
  audio: AudioEngine;
  hud: Hud;
  renderer: Renderer;
}

interface KeyState {
  left: boolean;
  right: boolean;
  jumpHeld: boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (target as HTMLElement).isContentEditable;
}

function isInteractiveControl(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest("button, a, summary, [role='button'], [role='radio']") !== null;
}

function digitSlotFromEvent(e: KeyboardEvent): number | null {
  if (e.code >= "Digit1" && e.code <= "Digit4") return Number(e.code.slice(5));
  if (e.key >= "1" && e.key <= "4") return Number(e.key);
  return null;
}

function boot(): void {
  const root = document.getElementById("app");
  if (!root) return;

  const defaultBlueprint = rawBlueprint as unknown as ActionWorldBlueprint;
  const validation = validateActionBlueprint(defaultBlueprint);
  if (!validation.valid) {
    showBlueprintErrors(root, validation.issues);
    return;
  }

  let session: Session | null = null;
  const keys: KeyState = { left: false, right: false, jumpHeld: false };

  const syncKeys = (jumpPressed: boolean): void => {
    if (!session) return;
    const { game } = session;
    if (game.view.sim.phase === "idle" && (keys.left || keys.right || jumpPressed)) {
      game.startRun();
    }
    game.setInput({
      left: keys.left,
      right: keys.right,
      jumpPressed,
      jumpHeld: keys.jumpHeld
    });
  };

  const resetKeys = (): void => {
    keys.left = false;
    keys.right = false;
    keys.jumpHeld = false;
    syncKeys(false);
  };

  const studio = createBlueprintStudio(defaultBlueprint, {
    onApply: (bp) => mountWorld(bp, { unlockAudio: true }),
    onBossDemo: (bp) => mountWorld(bp, { bossDemo: true, unlockAudio: true })
  });

  function mountWorld(blueprint: ActionWorldBlueprint, opts?: { bossDemo?: boolean; unlockAudio?: boolean }): void {
    const check = validateActionBlueprint(blueprint);
    if (!check.valid) {
      showBlueprintErrors(root!, check.issues);
      return;
    }

    const wasMuted = session?.audio.muted ?? false;
    session?.audio.close();

    const game = createGame(blueprint);
    const audio = createAudio(BASTION_AUDIO, blueprint, BASTION_SAMPLES);
    if (wasMuted) audio.setMuted(true);
    let inBossDemo = Boolean(opts?.bossDemo);

    const enterBossDemo = (): void => {
      inBossDemo = true;
      resetKeys();
      if (!audio.muted) audio.unlock();
      s.renderer.reset();
      audio.resetRun();
      hud.resetRun();
      game.retry();
      game.setSpeed("1x");
      game.jumpToBoss();
    };

    const hud = createHud(root!, blueprint, {
      castSkill: (index) => {
        if (game.view.sim.phase === "idle") game.startRun();
        game.castSkill(index);
      },
      upgradeSkill: (index) => game.upgradeSkill(index),
      startRun: () => {
        inBossDemo = false;
        game.startRun();
      },
      jumpToBoss: enterBossDemo,
      setSpeed: (sp) => game.setSpeed(sp),
      openBlueprint: () => {
        resetKeys();
        studio.open(blueprint);
      },
      toggleMute: () => {
        audio.setMuted(!audio.muted);
        hud.setMuted(audio.muted);
      },
      retry: () => {
        resetKeys();
        s.renderer.reset();
        audio.resetRun();
        hud.resetRun();
        game.retry();
        game.setSpeed("1x");
        if (inBossDemo) game.jumpToBoss();
        else game.startRun();
      }
    });
    if (wasMuted) hud.setMuted(true);

    const renderer = createRenderer(hud.canvas, hud.stage);
    const s: Session = { game, audio, hud, renderer };
    session = s;

    if (opts?.unlockAudio && !wasMuted) audio.unlock();
    if (inBossDemo) game.jumpToBoss();
  }

  mountWorld(defaultBlueprint);

  window.addEventListener("blur", resetKeys);

  const unlock = (): void => session?.audio.unlock();
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("pointerup", unlock, true);
  window.addEventListener("keydown", unlock, true);

  window.addEventListener("keydown", (e) => {
    if (!session || studio.isOpen() || e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e.target)) return;

    const slot = digitSlotFromEvent(e);
    if (slot !== null) {
      e.preventDefault();
      if (e.shiftKey) {
        session.game.upgradeSkill(slot);
      } else {
        if (session.game.view.sim.phase === "idle") session.game.startRun();
        session.game.castSkill(slot);
      }
      return;
    }

    const code = e.code;
    const key = e.key;
    if (code === "KeyA" || key === "ArrowLeft") {
      e.preventDefault();
      keys.left = true;
      syncKeys(false);
    } else if (code === "KeyD" || key === "ArrowRight") {
      e.preventDefault();
      keys.right = true;
      syncKeys(false);
    } else if ((code === "KeyW" || code === "Space" || key === "ArrowUp") && !(code === "Space" && isInteractiveControl(e.target))) {
      e.preventDefault();
      const firstPress = !keys.jumpHeld && !e.repeat;
      keys.jumpHeld = true;
      syncKeys(firstPress);
    }
  });

  window.addEventListener("keyup", (e) => {
    if (!session) return;
    const code = e.code;
    const key = e.key;
    if (code === "KeyA" || key === "ArrowLeft") {
      keys.left = false;
      syncKeys(false);
    } else if (code === "KeyD" || key === "ArrowRight") {
      keys.right = false;
      syncKeys(false);
    } else if (code === "KeyW" || code === "Space" || key === "ArrowUp") {
      keys.jumpHeld = false;
      syncKeys(false);
    }
  });

  let last = -1;
  const frame = (ts: number): void => {
    const delta = last < 0 ? 0 : ts - last;
    last = ts;
    if (session) {
      if (!studio.isOpen()) session.game.tick(delta);
      const events = session.game.drainEvents();
      session.audio.beginFrame();
      session.audio.handle(events, session.game.view.camera.x, session.game.view.camera.viewWidth);
      session.renderer.observe(events, session.game.view, ts);
      session.renderer.render(session.game.view, ts);
      session.hud.update(session.game.view, session.game.skillSummaries());
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

boot();
