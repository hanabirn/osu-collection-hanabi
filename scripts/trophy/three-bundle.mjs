/* Makes js/vendor/three-trophy.js: only the parts of three.js (MIT) that js/event/trophy.js uses.
   Run: node scripts/trophy/three-bundle.mjs <folder of the unpacked npm package "three"> */
import { build } from 'esbuild';
import { copyFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
const dir = resolve(process.argv[2]);
const names = 'ACESFilmicToneMapping, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PMREMGenerator, Path, PerspectiveCamera, PointLight, SRGBColorSpace, Scene, Shape, Vector3, WebGLRenderer';
await build({
    stdin: { contents: `export { ${names} } from './src/Three.js';`, resolveDir: dir },
    bundle: true, minify: true, format: 'esm', target: 'es2020', legalComments: 'none',
    banner: { js: '/* three.js 0.188.0, MIT licence: assets/trophy/three.LICENSE.txt. Made by scripts/trophy/three-bundle.mjs */' },
    outfile: 'js/vendor/three-trophy.js',
});
await copyFile(join(dir, 'LICENSE'), 'assets/trophy/three.LICENSE.txt');
