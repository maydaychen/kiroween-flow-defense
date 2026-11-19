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
    <main style="max-width:780px;margin:48px auto;padding:24px;background:#0b1117;border:1px solid #1f3042;border-radius:6px;">
      <p style="margin:0 0 8px;color:#22d3ee;font-family:ui-monospace,monospace;font-size:12px;">
        SKELETON CREW APP #2 • NOC CONTRACT VERIFIED (${validation.valid ? "PASS" : "FAIL"})
      </p>
      <h1 style="margin:0 0 12px;font-family:ui-monospace,monospace;color:#e2f1ff;letter-spacing:0.04em;">${blueprint.title}</h1>
      <p style="margin:0 0 18px;color:#7c94ab;line-height:1.5;">
        Kernel state initialized from <code>@kiroween/flow-defense-core</code>. Summon the interactive topology canvas
        and NOC telemetry HUD inside <strong>Kiro.app</strong> using the <code>summon-defense-app</code> skill.
      </p>
      <dl style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:0;font-family:ui-monospace,monospace;font-size:13px;">
        <div style="background:#121b24;padding:12px;border-radius:4px;border:1px solid #1f3042;">
          <dt style="color:#7c94ab;">Topology / Slots</dt>
          <dd style="margin:4px 0 0;font-weight:700;">${blueprint.map.width}x${blueprint.map.height} (${buildableCount} open)</dd>
        </div>
        <div style="background:#121b24;padding:12px;border-radius:4px;border:1px solid #1f3042;">
          <dt style="color:#7c94ab;">${blueprint.resources.budgetLabel}</dt>
          <dd style="margin:4px 0 0;font-weight:700;color:#f59e0b;">${simulation.budget}</dd>
        </div>
        <div style="background:#121b24;padding:12px;border-radius:4px;border:1px solid #1f3042;">
          <dt style="color:#7c94ab;">${blueprint.resources.integrityLabel}</dt>
          <dd style="margin:4px 0 0;font-weight:700;color:#22d3ee;">${simulation.integrity}%</dd>
        </div>
        <div style="background:#121b24;padding:12px;border-radius:4px;border:1px solid #1f3042;">
          <dt style="color:#7c94ab;">Surges / Appliances</dt>
          <dd style="margin:4px 0 0;font-weight:700;">${blueprint.waves.length} waves / ${blueprint.nodeTypes.length} nodes</dd>
        </div>
      </dl>
    </main>
  `;
}
