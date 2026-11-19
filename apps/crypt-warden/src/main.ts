import { createSimulation, validateBlueprint, type WorldBlueprint } from "@kiroween/flow-defense-core";
import rawBlueprint from "./blueprint.json";

const blueprint = rawBlueprint as WorldBlueprint;
const validation = validateBlueprint(blueprint);
const simulation = createSimulation(blueprint);

const root = document.getElementById("app");
if (root) {
  const buildableCount =
    blueprint.map.width * blueprint.map.height - simulation.occupiedCells.size;

  root.innerHTML = `
    <main style="max-width:780px;margin:48px auto;padding:24px;background:#121721;border:1px solid #2a3548;border-radius:10px;">
      <p style="margin:0 0 8px;color:#34d399;font-family:ui-monospace,monospace;font-size:12px;">
        SKELETON CREW APP #1 • CONTRACT VERIFIED (${validation.valid ? "PASS" : "FAIL"})
      </p>
      <h1 style="margin:0 0 12px;font-family:Georgia,serif;color:#f59e0b;">${blueprint.title}</h1>
      <p style="margin:0 0 18px;color:#94a0b8;line-height:1.5;">
        Kernel state initialized from <code>@kiroween/flow-defense-core</code>. Summon the full HTML5 Canvas vigil
        battlefield and procedural WebAudio SFX inside <strong>Kiro.app</strong> using the <code>summon-defense-app</code> skill.
      </p>
      <dl style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:0;font-family:ui-monospace,monospace;font-size:13px;">
        <div style="background:#1a2230;padding:12px;border-radius:8px;border:1px solid #2a3548;">
          <dt style="color:#94a0b8;">Grid / Buildable</dt>
          <dd style="margin:4px 0 0;font-weight:700;">${blueprint.map.width}x${blueprint.map.height} (${buildableCount} open)</dd>
        </div>
        <div style="background:#1a2230;padding:12px;border-radius:8px;border:1px solid #2a3548;">
          <dt style="color:#94a0b8;">${blueprint.resources.budgetLabel}</dt>
          <dd style="margin:4px 0 0;font-weight:700;color:#f59e0b;">${simulation.budget}</dd>
        </div>
        <div style="background:#1a2230;padding:12px;border-radius:8px;border:1px solid #2a3548;">
          <dt style="color:#94a0b8;">${blueprint.resources.integrityLabel}</dt>
          <dd style="margin:4px 0 0;font-weight:700;color:#34d399;">${simulation.integrity}</dd>
        </div>
        <div style="background:#1a2230;padding:12px;border-radius:8px;border:1px solid #2a3548;">
          <dt style="color:#94a0b8;">Waves / Towers</dt>
          <dd style="margin:4px 0 0;font-weight:700;">${blueprint.waves.length} waves / ${blueprint.nodeTypes.length} towers</dd>
        </div>
      </dl>
    </main>
  `;
}
