/* Makes js/vendor/three-site.js: only the parts of three.js (MIT) that js/event/trophy.js, js/shelf3d.js and js/intro3d.js use.
   Run: node scripts/three-bundle.mjs <folder of the unpacked npm package "three"> */
import { build } from 'esbuild';
import { copyFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
const dir = resolve(process.argv[2]);
const names = 'ACESFilmicToneMapping, AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Euler, ExtrudeGeometry, Float32BufferAttribute, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PCFSoftShadowMap, PMREMGenerator, Path, PerspectiveCamera, PlaneGeometry, PointLight, Points, PointsMaterial, Raycaster, SRGBColorSpace, Scene, ShaderMaterial, Shape, ShapeGeometry, ShapePath, SphereGeometry, Sprite, SpriteMaterial, Texture, TorusGeometry, TubeGeometry, Vector2, Vector3, WebGLRenderer';
await build({
    stdin: { contents: `export { ${names} } from './src/Three.js';`, resolveDir: dir },
    bundle: true, minify: true, format: 'esm', target: 'es2020', legalComments: 'none',
    banner: { js: '/* three.js 0.188.0, MIT licence: assets/trophy/three.LICENSE.txt. Made by scripts/three-bundle.mjs */' },
    outfile: 'js/vendor/three-site.js',
});
await copyFile(join(dir, 'LICENSE'), 'assets/trophy/three.LICENSE.txt');
