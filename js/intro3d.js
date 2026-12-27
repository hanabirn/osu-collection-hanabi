/* 🎆 The opening in 3D, on holidays only (owner 2026-12-27; js/site-intro.js loads it and plays its 2D opening when this
   is not there in time). The four modes fly in, become the logo, fireworks, the name; then the holiday's own things.
   The beats are the 2D opening's (assets/osu-resources/intro.mp3 played at 1 / 0.6).
   Letters: Space Grotesk Bold outlines (SIL OFL, licence with the site's fonts), made from assets/fonts/space-grotesk-latin.woff2. */
import * as T from './vendor/three-site.js';

const GLYPHS = {"H":[656,"M66 0L66 700L198 700L198 411L458 411L458 700L590 700L590 0L458 0L458 291L198 291L198 0Z"],"a":[578,"M224 -14Q171 -14 129 4Q87 23 62 58Q38 94 38 145Q38 196 62 230Q87 265 130 282Q174 300 230 300L366 300L366 328Q366 363 344 386Q322 408 274 408Q227 408 204 386Q181 365 174 331L58 370Q70 408 96 440Q123 471 168 490Q212 510 276 510Q374 510 431 461Q488 412 488 319L488 134Q488 104 516 104L556 104L556 0L472 0Q435 0 411 18Q387 36 387 66L387 67L368 67Q364 55 350 36Q336 16 306 1Q276 -14 224 -14ZM246 88Q299 88 332 118Q366 147 366 196L366 206L239 206Q204 206 184 191Q164 176 164 149Q164 122 185 105Q206 88 246 88Z"],"n":[616,"M70 0L70 496L194 496L194 431L212 431Q224 457 257 480Q290 504 357 504Q415 504 458 478Q502 451 526 404Q550 358 550 296L550 0L424 0L424 286Q424 342 396 370Q369 398 318 398Q260 398 228 360Q196 321 196 252L196 0Z"],"b":[638,"M368 -14Q301 -14 265 9Q229 32 212 60L194 60L194 0L70 0L70 700L196 700L196 439L214 439Q225 457 244 473Q262 489 292 500Q323 510 368 510Q428 510 479 480Q530 451 561 394Q592 337 592 256L592 240Q592 159 561 102Q530 45 479 16Q428 -14 368 -14ZM330 96Q388 96 427 134Q466 171 466 243L466 253Q466 325 428 362Q389 400 330 400Q272 400 233 362Q194 325 194 253L194 243Q194 171 233 134Q272 96 330 96Z"],"i":[266,"M70 0L70 496L196 496L196 0ZM133 554Q99 554 76 576Q52 598 52 634Q52 670 76 692Q99 714 133 714Q168 714 191 692Q214 670 214 634Q214 598 191 576Q168 554 133 554Z"],"o":[612,"M306 -14Q232 -14 173 16Q114 46 80 103Q46 160 46 240L46 256Q46 336 80 393Q114 450 173 480Q232 510 306 510Q380 510 439 480Q498 450 532 393Q566 336 566 256L566 240Q566 160 532 103Q498 46 439 16Q380 -14 306 -14ZM306 98Q364 98 402 136Q440 173 440 243L440 253Q440 323 402 360Q365 398 306 398Q248 398 210 360Q172 323 172 253L172 243Q172 173 210 136Q248 98 306 98Z"],"s":[524,"M276 -14Q179 -14 117 28Q55 70 42 148L158 178Q165 143 182 123Q198 103 222 94Q247 86 276 86Q320 86 341 102Q362 117 362 140Q362 163 342 176Q322 188 278 196L250 201Q198 211 155 228Q112 246 86 277Q60 308 60 357Q60 431 114 470Q168 510 256 510Q339 510 394 473Q449 436 466 376L349 340Q341 378 316 394Q292 410 256 410Q220 410 201 398Q182 385 182 363Q182 339 202 328Q222 316 256 310L284 305Q340 295 386 278Q431 262 458 232Q484 201 484 149Q484 71 428 28Q371 -14 276 -14Z"],"u":[616,"M259 -8Q201 -8 158 18Q114 45 90 92Q66 139 66 200L66 496L192 496L192 210Q192 154 220 126Q247 98 298 98Q356 98 388 136Q420 175 420 244L420 496L546 496L546 0L422 0L422 65L404 65Q392 40 359 16Q326 -8 259 -8Z"],"!":[298,"M85 230L85 700L213 700L213 230ZM150 -14Q109 -14 82 13Q54 39 54 81Q54 123 82 150Q109 176 150 176Q190 176 217 149Q244 123 244 81Q244 39 217 12Q190 -14 150 -14Z"],"0":[648,"M324 -14Q200 -14 125 54Q50 123 50 262L50 438Q50 573 125 644Q200 714 324 714Q449 714 524 644Q598 573 598 438L598 262Q598 123 524 54Q449 -14 324 -14ZM324 100Q399 100 434 141Q470 182 470 258L470 444Q470 521 430 560Q391 600 324 600Q255 600 216 559Q178 518 178 444L178 258Q178 179 214 140Q251 100 324 100Z"],"1":[452,"M258 0L258 606L240 606L146 384L12 384L155 700L386 700L386 0Z"],"2":[594,"M42 0L42 84Q42 157 66 206Q90 254 136 286Q181 317 247 337L314 358Q351 370 376 388Q401 405 414 430Q428 455 428 487L428 491Q428 541 394 570Q360 600 301 600Q243 600 208 568Q172 537 172 478L172 460L44 460L44 476Q44 552 78 605Q112 658 170 686Q229 714 301 714Q373 714 431 686Q489 659 522 610Q556 560 556 493L556 483Q556 416 528 370Q501 323 454 294Q407 264 347 245L283 225Q240 212 216 196Q192 181 182 162Q173 144 173 118L173 114L550 114L550 0Z"],"3":[608,"M304 -14Q225 -14 164 14Q103 42 68 94Q34 147 34 219L34 237L162 237L162 223Q162 167 201 134Q240 100 304 100Q369 100 404 131Q440 162 440 209L440 219Q440 251 424 271Q408 291 381 300Q354 310 320 310L180 310L180 450L406 570L406 586L52 586L52 700L548 700L548 530L337 418L337 402L374 402Q421 402 466 383Q510 364 539 324Q568 285 568 222L568 210Q568 142 535 92Q502 41 442 14Q383 -14 304 -14Z"],"4":[636,"M370 0L370 142L26 142L26 290L268 700L498 700L498 256L614 256L614 142L498 142L498 0ZM148 256L370 256L370 618L352 618L148 272Z"],"5":[600,"M303 -14Q221 -14 162 15Q102 44 70 97Q38 150 38 220L38 230L168 230L168 221Q168 171 202 136Q235 100 301 100Q367 100 402 136Q438 171 438 228L438 238Q438 294 402 327Q367 360 314 360Q285 360 266 352Q247 344 235 332Q223 320 215 308L60 308L60 700L538 700L538 584L188 584L188 413L206 413Q216 426 233 438Q250 450 277 458Q304 466 341 466Q403 466 454 440Q505 414 536 364Q566 313 566 239L566 227Q566 153 534 99Q503 45 444 16Q385 -14 303 -14Z"],"6":[618,"M312 -14Q232 -14 173 16Q114 46 82 99Q50 152 50 221L50 460Q50 545 84 602Q119 658 180 686Q240 714 318 714Q396 714 454 688Q511 662 542 613Q574 564 574 496L444 496Q444 538 415 569Q386 600 318 600Q251 600 214 565Q178 530 178 468L178 396L196 396Q213 416 248 434Q283 452 350 452Q411 452 462 426Q514 400 546 350Q578 301 578 231L578 219Q578 150 545 98Q512 45 452 16Q392 -14 312 -14ZM314 100Q377 100 414 133Q450 166 450 221L450 229Q450 266 434 293Q417 320 386 335Q356 350 314 350Q273 350 242 335Q211 320 194 293Q178 266 178 229L178 221Q178 166 214 133Q251 100 314 100Z"],"7":[554,"M131 0L131 26Q131 65 137 92Q143 120 163 155L398 570L398 586L26 586L26 700L530 700L530 548L282 105Q269 82 264 64Q259 46 259 20L259 0Z"],"8":[600,"M300 -14Q220 -14 158 10Q97 34 62 80Q28 125 28 187L28 199Q28 247 45 278Q62 310 88 328Q113 346 136 353L136 371Q113 379 90 397Q67 415 52 445Q38 475 38 517L38 529Q38 584 70 626Q103 667 162 690Q221 714 300 714Q379 714 438 690Q497 667 530 626Q562 584 562 529L562 517Q562 475 548 445Q533 415 510 397Q488 379 464 371L464 353Q488 346 513 328Q538 310 555 278Q572 247 572 199L572 187Q572 125 538 80Q503 34 442 10Q380 -14 300 -14ZM300 100Q369 100 406 126Q444 153 444 197L444 205Q444 249 408 276Q371 302 300 302Q230 302 193 276Q156 249 156 205L156 197Q156 153 194 126Q231 100 300 100ZM300 416Q364 416 399 439Q434 462 434 504L434 512Q434 554 398 577Q362 600 300 600Q238 600 202 577Q166 554 166 512L166 504Q166 462 201 439Q236 416 300 416Z"],"9":[618,"M300 -14Q222 -14 164 12Q107 38 76 87Q44 136 44 204L174 204Q174 162 204 131Q233 100 300 100Q368 100 404 136Q440 171 440 232L440 304L422 304Q405 284 370 266Q336 248 268 248Q208 248 156 274Q104 300 72 350Q40 399 40 469L40 481Q40 551 73 603Q106 655 166 684Q226 714 306 714Q386 714 445 684Q504 654 536 601Q568 548 568 479L568 240Q568 155 534 98Q499 42 438 14Q378 -14 300 -14ZM304 350Q346 350 376 365Q407 380 424 407Q440 434 440 471L440 479Q440 535 404 568Q367 600 304 600Q241 600 204 568Q168 535 168 479L168 471Q168 434 184 407Q201 380 232 365Q263 350 304 350Z"]};
const MODE = { standard: '#ff1f85', taiko: '#ff5405', catch: '#0fae55', mania: '#5f2bff' };
const c1 = (x) => Math.max(0, Math.min(1, x)), out = (x) => 1 - (1 - c1(x)) ** 3, inn = (x) => c1(x) ** 3, pop = (x) => { x = c1(x); return x ? 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2 : 0; };

function letters(text, size, depth) {
    const k = size / 1000, list = []; let x = 0;
    for (const ch of text) {
        const [w, d] = GLYPHS[ch], p = new T.ShapePath();
        for (const [, o, a] of d.matchAll(/([MLQZ])([^MLQZ]*)/g)) { const n = a.split(' ').map((v) => v * k); if (o === 'M') p.moveTo(n[0], n[1]); else if (o === 'L') p.lineTo(n[0], n[1]); else if (o === 'Q') p.quadraticCurveTo(...n); }
        const geo = new T.ExtrudeGeometry(p.toShapes(), { depth, bevelEnabled: true, bevelThickness: size * .035, bevelSize: size * .02, bevelSegments: 4, curveSegments: 10 });
        geo.translate(-w * k / 2, 0, -depth / 2); list.push({ geo, x: x + w * k / 2 }); x += w * k;
    }
    list.forEach((l) => { l.x -= x / 2; }); return list;
}
const circle = (x, y, r) => { const s = new T.Shape(); s.absarc(x, y, r, 0, Math.PI * 2); return s; };
const ring = (r, w) => { const s = circle(0, 0, r + w); s.holes.push(new T.Path().absarc(0, 0, r - w, 0, Math.PI * 2, true)); return s; };
const bar = (x, y, w, h, r) => { const s = new T.Shape(); s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s; };
function modeShapes(m) {
    const o = [ring(41, 4)];
    if (m === 'taiko') o.push(ring(28, 3), bar(-3, -26, 6, 52, .5));
    else if (m === 'catch') o.push(circle(0, 12, 8), circle(-12, -10, 7), circle(12, -10, 7));
    else if (m === 'mania') [[-19.5, 20], [-8.3, 36], [2.9, 36], [14.1, 20]].forEach(([x, h]) => o.push(bar(x, -h / 2, 5.4, h, 2.6)));
    else o.push(circle(0, 0, 22));
    return o;
}

/* host: the opening's own element; season: 'newyear' | 'xmas' | 'lunar'; colors: the season's sparks; year: the new year.
   Resolves when everything is on the graphics card: { start(), place(sub), stop() } */
export async function prepare(host, { season, colors, bg, year }) {
    const R = new T.WebGLRenderer({ antialias: true, alpha: true, failIfMajorPerformanceCaveat: true }), px = Math.min(devicePixelRatio, 2);
    const cv = R.domElement; cv.className = 'si-gl'; R.setPixelRatio(px); R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.1;
    const S = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, .1, 200), trash = [];
    const phys = (c, o = {}) => new T.MeshPhysicalMaterial({ color: c, roughness: .22, clearcoat: 1, clearcoatRoughness: .08, ...o });
    { // a soft room to mirror
        const rm = new T.Scene(), box = new T.BoxGeometry();
        for (const [c, k, p, z] of [['#b3a6a8', .55, [0, 0, 0], [20, 14, 20]], ['#ffffff', 12, [0, 6.8, 0], [7, .1, 5]], ['#ffd9ec', 9, [-9.8, 2, 3], [.1, 7, 3]], ['#dfe4ff', 9, [9.8, 2, 2], [.1, 6, 2.4]], ['#ffffff', 4, [3, 3, 9.8], [2.4, 5, .1]]]) { const m = new T.Mesh(box, new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(...p); m.scale.set(...z); rm.add(m); }
        S.environment = new T.PMREMGenerator(R).fromScene(rm, .03).texture; S.environmentIntensity = .5;
    }
    const key = new T.DirectionalLight('#fff', 2.2); key.position.set(4, 7, 9); S.add(key);
    for (const [c, x, y] of [['#8b7bff', 6, 3], ['#ff4fa3', -6, 0]]) { const l = new T.PointLight(c, 260); l.position.set(x, y, -5); S.add(l); }
    const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(.35, '#ffffff66'); r.addColorStop(1, '#fff0'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c); })();
    const glow = (color, size, op) => { const s = new T.Sprite(new T.SpriteMaterial({ map: dot, color, opacity: op, transparent: true, blending: T.AdditiveBlending, depthWrite: false })); s.scale.setScalar(size); return s; };
    const back = glow(bg, 34, .55); back.position.z = -12; S.add(back);
    const ext = (sh, d) => new T.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: 2.2, bevelSize: .8, bevelSegments: 5, curveSegments: 48 }).translate(0, 0, -d / 2);
    const gold = phys('#ffc34d', { metalness: .75, roughness: .24, emissive: '#d07a00', emissiveIntensity: .32 }), white = phys('#ffffff', { roughness: .16, emissive: '#ffd3e8', emissiveIntensity: .1 }), pink = phys('#ff2e8f', { emissive: '#ff2e8f', emissiveIntensity: .25 });

    const modes = Object.keys(MODE).map((m) => { const g = new T.Mesh(ext(modeShapes(m), 12), phys(MODE[m], { emissive: MODE[m], emissiveIntensity: .22 })); S.add(g); return g; });
    const logo = new T.Group(); S.add(logo);
    const rg = new T.Mesh(ext([ring(41, 4)], 14), pink); rg.scale.setScalar(.037); logo.add(rg);
    const plate = new T.Mesh(new T.CylinderGeometry(1.42, 1.42, .16, 72).rotateX(Math.PI / 2), phys('#14090f', { roughness: .45, clearcoat: .3 })); plate.position.z = -.12; logo.add(plate);
    for (const l of letters('osu!', 1.12, .26)) { const m = new T.Mesh(l.geo, white); m.position.set(l.x, -.27, .12); logo.add(m); }
    const name = new T.Group(); S.add(name);
    const word = letters('Hanabi', 1.55, .42).map((l) => { const m = new T.Mesh(l.geo, white); m.position.x = l.x; name.add(m); return m; });

    // ---- the holiday's own things ----
    const hang = [], put = (o, x, y, z, k) => { o.position.set(x, y, z); o.scale.setScalar(k); o.userData = { x, y }; S.add(o); hang.push(o); };
    const cyl = (a, b, h, m, y, to, seg = 24) => { const o = new T.Mesh(new T.CylinderGeometry(a, b, h, seg), m); o.position.y = y; to.add(o); return o; };
    let hat = null, snow = null, digits = null;
    if (season === 'newyear') { // the year in gold, half on each side of the logo (on a phone: under the name)
        digits = [year.slice(0, 2), year.slice(2)].map((s) => { const g = new T.Group(); for (const l of letters(s, 2.3, .6)) { const m = new T.Mesh(l.geo, gold); m.position.x = l.x; g.add(m); } S.add(g); return g; });
    } else if (season === 'xmas') {
        for (const [c, x, y, k] of [['#e0263c', -4.6, 2.6, .9], ['#f2b632', -3.4, 3.5, .6], ['#1f9d5a', 4.7, 2.4, .95], ['#4f8dff', 3.5, 3.4, .62], ['#ff5fae', 5.9, 3.6, .55], ['#ffffff', -5.9, 3.7, .55]]) {
            const g = new T.Group(); g.add(new T.Mesh(new T.SphereGeometry(.5, 40, 28), phys(c, { metalness: .55, roughness: .16 }))); cyl(.13, .15, .16, gold, .55, g); const h = new T.Mesh(new T.TorusGeometry(.09, .022, 10, 24), gold); h.position.y = .7; g.add(h); cyl(.01, .01, 9, gold, 5.2, g, 6); put(g, x, y, -.8, k);
        }
        hat = new T.Group(); const red = phys('#b80a1c', { roughness: .75, clearcoat: 0, side: T.DoubleSide }), wh = phys('#ffffff', { roughness: .95, clearcoat: 0 });
        const c = new T.CatmullRomCurve3([[0, 0, 0], [.05, .5, 0], [.3, .95, 0], [.8, 1.05, 0], [1.05, .72, .05]].map((a) => new T.Vector3(...a))), tube = new T.TubeGeometry(c, 40, 1, 32), p = tube.attributes.position;
        for (let i = 0; i <= 40; i++) { const o = c.getPointAt(i / 40), r = .78 * (1 - i / 40) ** .8 + .07; for (let j = 0; j <= 32; j++) { const k = i * 33 + j; p.setXYZ(k, o.x + (p.getX(k) - o.x) * r, o.y + (p.getY(k) - o.y) * r, o.z + (p.getZ(k) - o.z) * r); } }
        tube.computeVertexNormals(); const brim = new T.Mesh(new T.TorusGeometry(.78, .17, 18, 48), wh); brim.rotation.x = Math.PI / 2; const pom = new T.Mesh(new T.SphereGeometry(.2, 24, 18), wh); pom.position.set(1.06, .66, .05);
        hat.add(new T.Mesh(tube, red), brim, pom); hat.position.set(-.78, 1.2, .1); hat.rotation.z = .42; hat.scale.setScalar(.82); logo.add(hat);
        const q = []; for (let i = 0; i < 420; i++) q.push((Math.random() - .5) * 20, Math.random() * 12 - 6, Math.random() * 12 - 8);
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(q, 3)); snow = new T.Points(g, new T.PointsMaterial({ size: .09, map: dot, transparent: true, depthWrite: false, opacity: .9 })); S.add(snow);
    } else if (season === 'lunar') {
        const red = phys('#c40d1a', { emissive: '#ff1a08', emissiveIntensity: .4, roughness: .5, clearcoat: .2 }), pts = [];
        for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI; pts.push(new T.Vector2(.2 + Math.sin(a) * .42 + Math.cos(i * Math.PI / 3) * .012, -Math.cos(a) * .5)); }
        const body = new T.LatheGeometry(pts, 48);
        for (const [x, y, k] of [[-4.7, 2.1, 1.15], [-6.1, 3.1, .8], [4.7, 2.1, 1.15], [6.1, 3.1, .8]]) { const g = new T.Group(); g.add(new T.Mesh(body, red)); for (const e of [-.52, .52]) cyl(.23, .23, .1, gold, e, g, 32); cyl(.01, .01, 9, gold, 5, g, 6); for (let i = 0; i < 9; i++) { const f = cyl(.014, .018, .5, red, -.82, g, 6); f.position.x = Math.cos(i * .7) * .07; f.position.z = Math.sin(i * .7) * .07; } g.add(glow('#ff5a30', 2.6, .4)); put(g, x, y, -.8, k); }
    }

    // ---- fireworks, worked out on the graphics card: every spark has a short tail of fainter copies ----
    const TAIL = 6, V = [], C = [], I = [], P = [];
    const burst = (t, p, n, sp, cs, life) => { for (let k = 0; k < n; k++) { const y = 1 - 2 * (k + .5) / n, a = k * 2.399963, r = Math.sqrt(1 - y * y), s = sp * (.86 + Math.random() * .28), c = new T.Color(cs[k % cs.length]), l = life * (.75 + Math.random() * .35); for (let q = 0; q < TAIL; q++) { P.push(...p); V.push(Math.cos(a) * r * s, y * s, Math.sin(a) * r * s); C.push(c.r, c.g, c.b); I.push(t, q, l); } } };
    burst(1.17, [0, 1.05, 0], 420, 10.5, [...colors, '#ff5fae'], 1.7);
    const more = season === 'newyear' ? 26 : season === 'lunar' ? 8 : 0;
    for (let i = 0; i < more; i++) burst(1.5 + i * (season === 'newyear' ? .17 : .3) + Math.random() * .1, [(i % 2 ? 1 : -1) * (1.6 + Math.random() * 6), .4 + Math.random() * 3.6, -4.5 - Math.random() * 2], 170, 4.6 + Math.random() * 2.6, [colors[i % colors.length], colors[(i + 1 + (i >> 2)) % colors.length]], 1.6);
    const fg = new T.BufferGeometry(); for (const [k, a] of [['position', P], ['v', V], ['c', C], ['i', I]]) fg.setAttribute(k, new T.Float32BufferAttribute(a, 3));
    const fm = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { t: { value: 0 }, px: { value: 1 } },
        vertexShader: `attribute vec3 v,c;attribute vec3 i;uniform float t,px;varying vec4 vc;void main(){float a=t-i.x-i.y*.035;float life=i.z;float e=clamp(a/life,0.,1.);vec3 p=position+v*(1.-exp(-2.1*max(a,0.)))/2.1;p.y-=.55*a*a;vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;float on=step(0.,a)*step(a,life);float f=(1.-e)*(1.-i.y/${TAIL}.);vc=vec4(mix(vec3(1.),c,smoothstep(0.,.18,e)),f*on*.9*(.75+.25*sin(a*40.+i.x*90.+v.x*30.)));gl_PointSize=on*px*(1.-i.y*.12)*(1.-e*.5)*5./-m.z;}`,
        fragmentShader: 'varying vec4 vc;void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,0.,d);float k=vc.a*a*a*2.2;gl_FragColor=vec4(vc.rgb*k,k);}' });
    const fire = new T.Points(fg, fm); fire.frustumCulled = false; S.add(fire);

    let raf = 0, t0 = 0, sub = null, lastW = 0, lastH = 0;
    const v = new T.Vector3();
    function draw(t) {
        const W = host.clientWidth || innerWidth, H = host.clientHeight || innerHeight, asp = W / H, thin = asp < .9, over = digits && asp < 1.55; // over: no room beside the logo, the year stands above it
        if (W !== lastW || H !== lastH) { R.setSize(W, H, false); lastW = W; lastH = H; }
        const half = Math.tan(cam.fov * Math.PI / 360), D = Math.max((over ? 4.1 : season === 'xmas' ? 3.75 : 3.5) / half, 2.95 / half / asp) * (1 + .35 * (1 - out(t / 1.3)));
        cam.aspect = asp; cam.position.set(Math.sin(t * .35) * .5, .35, D); cam.lookAt(0, over ? .45 : season === 'xmas' ? .2 : -.1, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
        fm.uniforms.px.value = 30 * H / 900 * px; fm.uniforms.t.value = t;
        modes.forEach((m, i) => { const a = pop((t - .11 - i * .18) / .24), g = inn((t - .86) / .3); m.visible = a > 0 && g < 1; m.scale.setScalar(Math.max(.0001, .0185 * (thin ? .66 : 1) * a * (1 - g * .6))); m.position.set((i - 1.5) * (thin ? 1.35 : 2.1) * (1 - g), .2 + g * .95 - (1 - a) * .8, 1.6 * g); m.rotation.y = (1 - a) * -3.2 + Math.sin(t * 3 + i) * .25 + g * 5; });
        const land = pop((t - 1.13) / .42), flash = t > 1.17 ? Math.max(0, 1 - (t - 1.17) / .5) : 0;
        logo.visible = t > 1.13; logo.position.y = 1.05; logo.scale.setScalar(.55 + .45 * land); logo.rotation.set(Math.sin(t * 1.1) * .06, Math.sin(t * .9) * .3 - (1 - out((t - 1.13) / .9)) * Math.PI * 2, 0);
        name.position.y = -1.95; name.rotation.y = Math.sin(t * .9) * .1;
        word.forEach((m, i) => { const a = out((t - 1.41 - i * .045) / .42); m.visible = a > 0; m.position.y = (a - 1) * 1.1; m.position.z = (1 - a) * 1.5; m.rotation.x = (a - 1) * 1.9; m.scale.setScalar(.4 + .6 * a); });
        back.material.opacity = .55 + flash * 1.6; pink.emissiveIntensity = .25 + flash * 1.6;
        if (hat) { const a = (t - 1.75) / .35; hat.visible = a > 0; hat.position.y = 1.2 + (1 - out(a)) * 1.6; }
        if (digits) digits.forEach((g, i) => { const a = pop((t - 1.62 - i * .12) / .5), s = i ? 1 : -1; g.visible = a > 0; g.scale.setScalar(Math.max(.001, a * (over ? .42 : 1))); if (over) g.position.set(s * .66, 3.05, 0); else g.position.set(s * Math.min(3.75, half * D * asp - 1.6), .25, -.2); g.rotation.y = s * (over ? -.08 : -.28) + Math.sin(t * .9 + i) * .16 + (1 - out((t - 1.62 - i * .12) / .8)) * s * 3; });
        hang.forEach((o, i) => { const a = out((t - 1.5 - i * .08) / .7); o.position.y = o.userData.y + (1 - a) * 5; o.position.x = o.userData.x * (thin ? .42 : Math.min(1, asp / 1.7)); o.rotation.set(0, t * .5 + i, Math.sin(t * 1.3 + i) * .06); });
        if (snow) { const p = snow.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) - .016; p.setXYZ(i, p.getX(i) + Math.sin(t + i) * .003, y < -6 ? 6 : y, p.getZ(i)); } p.needsUpdate = true; }
        if (sub) { v.set(0, -2.4, 0).project(cam); sub.style.top = `${(1 - v.y) / 2 * H + 4}px`; }
        R.render(S, cam);
    }
    const stop = () => { cancelAnimationFrame(raf); raf = 0; S.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); S.environment.dispose(); dot.dispose(); R.dispose(); R.forceContextLoss(); cv.remove(); };
    try { host.prepend(cv); await R.compileAsync(S, cam); draw(3); draw(0); } catch (e) { stop(); throw e; } // draw(3): everything on the card before the first beat
    return { stop, start(line) { sub = line; t0 = performance.now(); const tick = (n) => { raf = requestAnimationFrame(tick); draw((n - t0) / 1000); }; raf = requestAnimationFrame(tick); } };
}
