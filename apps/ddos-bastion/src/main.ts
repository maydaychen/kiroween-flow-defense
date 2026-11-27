/// <reference types="vite/client" />
import { validateActionBlueprint, type ActionWorldBlueprint } from "@kiroween/flow-defense-core";
import "./styles.css";
import rawBlueprint from "./blueprint.json";
import { BASTION_AUDIO, createAudio, type AudioEngine } from "./audio";
import { BASTION_SAMPLES } from "./audio-samples";
import { canCastSkills, handleSkillKey, isBossDemoLaunch, isPauseKey, togglePauseSpeed } from "./controls";
import { createGame } from "./game";
import { createHud, showBlueprintErrors, type Hud } from "./hud";
import { createRenderer, type Renderer } from "./renderer";
import { scheduleIdleUpgradeWarmup, warmUpgradeAssets } from "./sprite-assets";
import { createBlueprintStudio } from "./studio";

interface Session {
  game: ReturnType<typeof createGame>;
  audio: AudioEngine;
  hud: Hud;
  renderer: Renderer;
  enterBossDemo(opts?: { unlockAudio?: boolean }): void;
  /** Last cooldown nudge already voiced by `audio.cooldownDenied()`. */
  nudgeSeq: number;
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
  // Physical jump keys currently held (by e.code), so releasing W while Space is still down keeps jumpHeld.
  const jumpKeys = new Set<string>();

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
    jumpKeys.clear();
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

    const enterBossDemo = (o?: { unlockAudio?: boolean }): void => {
      inBossDemo = true;
      // JUMP_TO_BOSS raises skill levels, so the evolved skill sprites are needed immediately.
      warmUpgradeAssets();
      resetKeys();
      if (!audio.muted && o?.unlockAudio !== false) audio.unlock();
      s.renderer.reset();
      audio.resetRun();
      hud.resetRun();
      game.retry();
      game.setSpeed("1x");
      game.jumpToBoss();
    };

    const hud = createHud(root!, blueprint, {
      castSkill: (index) => {
        if (!canCastSkills(game)) return;
        if (game.view.sim.phase === "idle") game.startRun();
        game.castSkill(index);
      },
      upgradeSkill: (index) => game.upgradeSkill(index),
      startRun: () => {
        inBossDemo = false;
        game.startRun();
      },
      jumpToBoss: () => enterBossDemo(),
      setSpeed: (sp) => game.setSpeed(sp),
      openBlueprint: () => {
        resetKeys();
        studio.open(blueprint);
      },
      toggleMute: () => {
        if (!audio.muted && !audio.running) {
          audio.unlock();
        } else {
          audio.setMuted(!audio.muted);
          if (!audio.muted) audio.unlock();
        }
        hud.setMuted(audio.muted, !audio.running);
      },
      isJumpHeld: () => keys.jumpHeld,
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

    const renderer = createRenderer(hud.canvas, hud.stage);
    const s: Session = { game, audio, hud, renderer, enterBossDemo, nudgeSeq: 0 };
    session = s;

    // Try to start audio right away. Browsers that block autoplay keep the context suspended and the HUD shows "enable sound".
    if (!wasMuted) audio.unlock();
    hud.setMuted(audio.muted, !audio.running);
    if (inBossDemo) {
      warmUpgradeAssets();
      game.jumpToBoss();
    }
  }

  mountWorld(defaultBlueprint);
  // `?demo=boss` deep-links straight into the Boss Arena Demo and tries to unlock audio immediately as well.
  if (isBossDemoLaunch(window.location.search)) (session as Session | null)?.enterBossDemo();

  window.addEventListener("blur", resetKeys);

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
    if (!session || studio.isOpen() || e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e.target)) return;

    const phase = session.game.view.sim.phase;
    if (isPauseKey(e, { studioOpen: studio.isOpen(), overlayOpen: phase === "victory" || phase === "defeat" })) {
      e.preventDefault();
      session.game.setSpeed(togglePauseSpeed(session.game.view.speed));
      return;
    }

    if (handleSkillKey(e, session.game) !== "none") {
      e.preventDefault();
      return;
    }

    const code = e.code;
    const key = e.key;
    if (code === "KeyA" || key === "ArrowLeft") {
      e.preventDefault();
      // Key-repeat events carry no new input: skip the setInput state clone.
      if (!keys.left) {
        keys.left = true;
        syncKeys(false);
      }
    } else if (code === "KeyD" || key === "ArrowRight") {
      e.preventDefault();
      if (!keys.right) {
        keys.right = true;
        syncKeys(false);
      }
    } else if ((code === "KeyW" || code === "Space" || key === "ArrowUp") && !(code === "Space" && isInteractiveControl(e.target))) {
      e.preventDefault();
      const tag = code || key;
      if (!jumpKeys.has(tag)) {
        const firstPress = jumpKeys.size === 0 && !e.repeat;
        jumpKeys.add(tag);
        keys.jumpHeld = true;
        syncKeys(firstPress);
      }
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
      jumpKeys.delete(code || key);
      keys.jumpHeld = jumpKeys.size > 0;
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
      const nudge = session.game.view.cooldownNudge;
      if (nudge && nudge.seq !== session.nudgeSeq) {
        session.nudgeSeq = nudge.seq;
        session.audio.cooldownDenied();
      }
      session.renderer.observe(events, session.game.view, ts);
      session.renderer.render(session.game.view, ts);
      session.hud.update(session.game.view, session.game.skillSummaries());
      // Cached setter: no DOM write unless the mute/locked state changed (e.g. an async resume() finished).
      session.hud.setMuted(session.audio.muted, !session.audio.running);
      // First frame is on screen: load the Lv.2 / Lv.3 sprites in idle batches (schedules only once).
      scheduleIdleUpgradeWarmup();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

boot();
