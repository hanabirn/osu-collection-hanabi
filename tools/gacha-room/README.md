# The gacha room in Blender

Everything 3D in 🎰 轉蛋 (js/gacha-room.js, js/gacha-alive.js) is made here. Blender 5.3, Cycles, no outside assets.

- `rooms.py` the 9 rooms, seen from the page's own camera. `CROP=1 bash r.sh 3200 80 -f plain …` (machine and shelf → `<room>-f.png`), `bash r.sh 3200 80 -f plain:plate …` (the room without them → `<room>-plate-f.png`).
- `items.py` rugs, props, wall and ceiling things, each once in neutral light: `bash it.sh 4800 56 plant,cactus,…` → `it/<id>.png` + `.json` (place in the view).
- `alive.py` fish and petal as models the page moves: `blender -b --factory-startup -P alive.py -- <folder>/alive`.
- `packall.py <site folder>` → `assets/gacha/*.webp`, `assets/gacha/t/*.webp` (shop pictures), `alive.json`, `js/gacha-art.js`.
- `live.py` opens a visible Blender and puts some of the models together part by part: `blender --factory-startup -P live.py`.
- `dump.json` is the shape of the page's machine and shelf; when those change in js/gacha.js, export it again and render the rooms anew.
