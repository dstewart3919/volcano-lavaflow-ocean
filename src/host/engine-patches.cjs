/* Fixes the engine needs that are not in fx-lab yet. Applied by tools/build.cjs on the way into dist/, so src/engine stays exactly as synced.
   Each: the file, the text to find (must match exactly once, or the build stops), its replacement, and why. Carry one over to fx-lab, sync, then delete it here. */
module.exports = [
  { file: 'src/engine/renderer/pe_post.js', why: 'one NaN in the emissive layer spread through the bloom chain and blacked out the whole frame (seen on a software renderer; GPUs may differ on max(NaN,0))',
    find: `vec3 e=(texture(uEm,vUv-d*.5).rgb+texture(uEm,vUv+d*.5).rgb)*.5*uEmK;`,
    put: `vec3 e=(texture(uEm,vUv-d*.5).rgb+texture(uEm,vUv+d*.5).rgb)*.5*uEmK; if(any(isnan(e))||any(isinf(e))) e=vec3(0.);` },
  { file: 'src/engine/core/core_shaders.js', why: 'the sky cube map is bound by hand on texture unit 12 (water, planet, car, falls...) and two more on 10 and 11 (planet), but a program with that many other textures was handed those units too: with the FFT ocean on, the planet and water passes failed to draw (GL_INVALID_OPERATION)',
    find: `if (unit === 13)
        unit = 15;`,
    put: `if (unit === 10 && L.uCubeA)
        unit = 12;
      if (unit === 12 && L.uSkyCube)
        unit = 13;
      if (unit === 13)
        unit = 15;` },
  { file: 'src/engine/water/shaders.js', why: 'white sails along rocky coasts: the dry part of the water mesh lies 1 m under the ground, but on a steep shore the coarser terrain mesh leaves more than that open and the sheet poked out. It now lies 7 m under',
    find: `y=k>0.?min(s/k,t.r):t.r-1.; }`,
    put: `y=k>0.?min(s/k,t.r):t.r-7.; }` }
];
