// MinaCalc (Etterna's difficulty calculator, MIT) for the browser: a plain C entry point over MinaSDCalc.
// Built by .github/workflows/minacalc-wasm.yml (branch build/minacalc-wasm); the output lives in
// js/vendor/minacalc/ on the site. Used by js/skill-radar.js for osu!mania's skillsets.
#include "Etterna/MinaCalc/MinaCalc.h"
#include <memory>
#include <vector>

static std::unique_ptr<Calc> calc;

extern "C" {
int mina_version() { return GetCalcVersion(); }

// rows: notes[i] = the columns hit in row i (bit per column), times[i] = its time in seconds.
// rate: music rate (DT 1.5, HT 0.75); goal: the score's accuracy (0.93 = Etterna's default MSD).
// Writes Overall, Stream, Jumpstream, Handstream, Stamina, JackSpeed, Chordjack, Technical to out.
int mina_calc(const unsigned* notes, const float* times, int n, float rate, float goal, unsigned keycount, float* out) {
    if (!calc) calc = std::make_unique<Calc>();
    std::vector<NoteInfo> ni(n);
    for (int i = 0; i < n; i++) { ni[i].notes = notes[i]; ni[i].rowTime = times[i]; }
    std::vector<float> r;
    try { r = MinaSDCalc(ni, rate, goal, keycount, calc.get()); } catch (...) { return -1; }
    for (int i = 0; i < 8 && i < (int)r.size(); i++) out[i] = r[i];
    return (int)r.size();
}
}
