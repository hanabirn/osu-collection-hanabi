# MinaCalc (WebAssembly)

Etterna's difficulty calculator, used by the skill radar (js/skill-radar.js) for osu!mania's
skillsets: Stream, Jumpstream, Handstream, Stamina, JackSpeed, Chordjack, Technical.

- Source: https://github.com/etternagame/etterna, `src/Etterna/MinaCalc` at the commit in SOURCE.txt.
- Licence: MIT, see LICENSE (Copyright (c) 2016-2023 Etterna).
- Built by `.github/workflows/minacalc-wasm.yml` on the `build/minacalc-wasm` branch (Emscripten,
  with `tools/minacalc/wrapper.cpp` as the entry point); `minacalc.js` / `minacalc.wasm` are its output,
  unchanged. The only change to the source: the debug-only `load_calc_params_from_disk` call is dropped
  (it does not exist in the standalone build).
