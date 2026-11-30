---
name: game-asset-handoff
description: Qualify a Blender-made 3D asset, modular scenery seam, or loop animation in Cozy Farm. Do not use for ordinary UI, audio, or 2D asset changes.
---

# Game asset handoff

1. Keep the Lavender Bay art workflow. Pin the source asset, baseline, target scene and game camera. Call out any path or interactable area that must stay clear.
2. Compare the lit asset and its silhouette at the same game angle. Repair geometry only if outline, contact, joining edges or occlusion need it; use material work for surface detail. If unclear, add one view that reveals the suspect seam. For repeated parts, check one representative connected pair per mating type rather than every placement.
3. Export with deliberate names and supported texture/mesh settings. Inspect what the export contains, then separately import and compare at play scale in a browser. Check the actual gesture if the asset can be used. For a loop, check movement/contact through the seam, not just the endpoint poses.
4. Record baseline, candidate and evidence hashes, and mark visual, interaction and performance checks separately as passed, failed or not run. Keep the original for rollback. Do not install an upstream bundle, execute downloaded scripts, or introduce a model or paid dependency for this workflow.

Sources: [Blender assembly/asset QA](https://github.com/EL4CTEO/blender-skills/tree/ab601e27a247c18773924188eb580f81c561b249) and [geometry versus visual detail, one revealing view](https://github.com/wrong-nebula/coevolution/tree/29869f870a5e91aaddb13faa3b720332c6d44f0e). Local procedures, not a bundled pipeline.
