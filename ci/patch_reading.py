# rosu-pp-js 4.0.1 was written before rosu-pp's pp-update added osu!'s Reading skill.
# This wires the new osu! fields through: difficulty `reading` / `readingDifficultNoteCount`,
# performance `ppReading`, strains `reading`. Run from the rosu-pp-js folder.
import sys

def edit(path, pairs):
    s = open(path, encoding='utf-8').read()
    for old, new in pairs:
        n = s.count(old)
        if n != 1:
            sys.exit(f'{path}: expected 1 match, found {n}: {old[:60]!r}')
        s = s.replace(old, new)
    open(path, 'w', encoding='utf-8', newline='\n').write(s)

edit('src/attributes/difficulty.rs', [
    ('    pub speed_difficult_strain_count: Option<f64>,\n',
     '    pub speed_difficult_strain_count: Option<f64>,\n'
     '    /// Weighted number of hard-to-read notes (osu!, pp-update).\n'
     '    #[wasm_bindgen(js_name = "readingDifficultNoteCount", readonly)]\n'
     '    pub reading_difficult_note_count: Option<f64>,\n'),
    ('        let OsuDifficultyAttributes {\n',
     '        let OsuDifficultyAttributes {\n            reading,\n            reading_difficult_note_count,\n'),
    ('            flashlight: Some(flashlight),\n',
     '            flashlight: Some(flashlight),\n            reading: Some(reading),\n'
     '            reading_difficult_note_count: Some(reading_difficult_note_count),\n'),
    ('        let JsDifficultyAttributes {\n',
     '        let JsDifficultyAttributes {\n            reading_difficult_note_count,\n'),
    ('return Ok(Self::Osu(OsuDifficultyAttributes {\n',
     'return Ok(Self::Osu(OsuDifficultyAttributes {\n'
     '                        reading: reading.unwrap_or(0.0),\n'
     '                        reading_difficult_note_count: reading_difficult_note_count.unwrap_or(0.0),\n'),
])
edit('src/attributes/performance.rs', [
    ('    pub pp_speed: Option<f64>,\n',
     '    pub pp_speed: Option<f64>,\n'
     '    /// The reading portion of the final pp (osu!, pp-update).\n'
     '    #[wasm_bindgen(js_name = "ppReading", readonly)]\n'
     '    pub pp_reading: Option<f64>,\n'),
    ('                pp_speed,\n                effective_miss_count,\n',
     '                pp_speed,\n                pp_reading,\n                effective_miss_count,\n'),
    ('                pp_speed: Some(pp_speed),\n',
     '                pp_speed: Some(pp_speed),\n                pp_reading: Some(pp_reading),\n'),
])
edit('src/strains.rs', [
    ('                flashlight,\n            }) => Self {\n',
     '                flashlight,\n                reading,\n            }) => Self {\n'),
    ('                flashlight: Some(flashlight),\n',
     '                flashlight: Some(flashlight),\n                reading: Some(reading),\n'),
])
print('patched')
