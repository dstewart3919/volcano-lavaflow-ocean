/* Fixes the engine needs that are not in fx-lab yet. Applied by tools/build.cjs on the way into dist/, so src/engine stays exactly as synced.
   Each: the file, the text to find (must match exactly once, or the build stops), its replacement, and why. Carry one over to fx-lab, sync, then delete it here. */
module.exports = [
  { file: 'src/engine/renderer/pe_post.js', why: 'one NaN in the emissive layer spread through the bloom chain and blacked out the whole frame (seen on a software renderer; GPUs may differ on max(NaN,0))',
    find: `vec3 e=(texture(uEm,vUv-d*.5).rgb+texture(uEm,vUv+d*.5).rgb)*.5*uEmK;`,
    put: `vec3 e=(texture(uEm,vUv-d*.5).rgb+texture(uEm,vUv+d*.5).rgb)*.5*uEmK; if(any(isnan(e))||any(isinf(e))) e=vec3(0.);` }
];
