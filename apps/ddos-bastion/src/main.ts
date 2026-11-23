/// <reference types="vite/client" />
import { validateBlueprint, type WorldBlueprint } from "@kiroween/flow-defense-core";
import "./styles.css";
import rawBlueprint from "./blueprint.json";
import { BASTION_AUDIO, createAudio } from "./audio";
import { createGame, pointerToCell } from "./game";
import { createHud, showBlueprintErrors } from "./hud";
import { createRenderer } from "./renderer";

function boot(): void {
  const root = document.getElementById("app");
  if (!root) return;

  const blueprint = rawBlueprint as unknown as WorldBlueprint;
  const validation = validateBlueprint(blueprint);
  if (!validation.valid) {
    showBlueprintErrors(root, validation.issues);
    return;
  }

  const game = createGame(blueprint);
  const audio = createAudio(BASTION_AUDIO);
  const hud = createHud(root, blueprint, {
    arm: (index) => game.armBuild(index),
    startWave: () => game.startWave(),
    setSpeed: (s) => game.setSpeed(s),
    toggleMute: () => {
      audio.setMuted(!audio.muted);
      hud.setMuted(audio.muted);
    },
    setTargeting: (mode) => game.setTargeting(mode),
    upgrade: () => game.upgradeSelected(),
    sell: () => game.sellSelected(),
    retry: () => game.retry()
  });
  const renderer = createRenderer(hud.canvas, hud.stage);
  const { width, height } = blueprint.map;

  const cellAt = (e: PointerEvent) => {
    const rect = hud.canvas.getBoundingClientRect();
    return pointerToCell(renderer.layout, e.clientX - rect.left, e.clientY - rect.top, width, height);
  };

  hud.canvas.addEventListener("pointermove", (e) => game.hover(cellAt(e)));
  hud.canvas.addEventListener("pointerleave", () => game.hover(null));
  hud.canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const cell = cellAt(e);
    game.hover(cell);
    game.pointerDown(cell);
  });
  hud.canvas.addEventListener("pointerup", (e) => {
    if (e.button !== 0) return;
    game.pointerUp(cellAt(e));
    if (e.pointerType !== "mouse") game.hover(null);
  });
  hud.canvas.addEventListener("pointercancel", () => game.pointerCancel());

  // The first user gesture unlocks audio; later gestures retry a suspended context.
  const unlock = (): void => audio.unlock();
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("pointerup", unlock, true);
  window.addEventListener("keydown", unlock, true);

  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") {
      game.clearSelection();
    } else if (e.key >= "1" && e.key <= "4") {
      game.armBuild(Number(e.key));
    }
  });

  let last = -1;
  const frame = (ts: number): void => {
    const delta = last < 0 ? 0 : ts - last;
    last = ts;
    game.tick(delta);
    audio.beginFrame();
    // Every drained event reaches the sound engine once, so wave_cleared plays its cue.
    audio.handle(game.drainEvents(), game.view.nodeNames);
    renderer.render(game.view, ts);
    hud.update(game.view, game.inspect());
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

boot();
