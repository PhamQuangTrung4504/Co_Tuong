import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_DIR = resolve(ROOT, 'public', 'assets', 'game', 'sprites');
mkdirSync(OUT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
};

// Minimal local static server for Three.js ES module & painted PBR textures
const server = createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/' || urlPath === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><body style="margin:0;background:transparent;"><canvas id="c" width="256" height="256"></canvas></body></html>`);
    return;
  }
  const filePath = join(ROOT, decodeURIComponent(urlPath));
  if (!filePath.startsWith(ROOT) || !existsSync(filePath)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  res.end(readFileSync(filePath));
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

try {
  const page = await browser.newPage({ viewport: { width: 256, height: 256 } });
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });

  const jobs = [
    { out: 'w-k', side: 'w', faceUrl: '/public/assets/game/pieces/master-general/face-red.webp', isBack: false, masterGeneral: true },
    { out: 'w-a', side: 'w', faceUrl: '/public/assets/game/pieces/red-a.webp', isBack: false },
    { out: 'w-b', side: 'w', faceUrl: '/public/assets/game/pieces/red-b.webp', isBack: false },
    { out: 'w-n', side: 'w', faceUrl: '/public/assets/game/pieces/red-n.webp', isBack: false },
    { out: 'w-r', side: 'w', faceUrl: '/public/assets/game/pieces/red-r.webp', isBack: false },
    { out: 'w-c', side: 'w', faceUrl: '/public/assets/game/pieces/red-c.webp', isBack: false },
    { out: 'w-p', side: 'w', faceUrl: '/public/assets/game/pieces/red-p.webp', isBack: false },
    { out: 'b-k', side: 'b', faceUrl: '/public/assets/game/pieces/master-general/face-black.webp', isBack: false, masterGeneral: true },
    { out: 'b-a', side: 'b', faceUrl: '/public/assets/game/pieces/black-a.webp', isBack: false },
    { out: 'b-b', side: 'b', faceUrl: '/public/assets/game/pieces/black-b.webp', isBack: false },
    { out: 'b-n', side: 'b', faceUrl: '/public/assets/game/pieces/black-n.webp', isBack: false },
    { out: 'b-r', side: 'b', faceUrl: '/public/assets/game/pieces/black-r.webp', isBack: false },
    { out: 'b-c', side: 'b', faceUrl: '/public/assets/game/pieces/black-c.webp', isBack: false },
    { out: 'b-p', side: 'b', faceUrl: '/public/assets/game/pieces/black-p.webp', isBack: false },
    { out: 'back-w', side: 'w', faceUrl: '/public/assets/game/pieces/back-red.webp', isBack: true },
    { out: 'back-b', side: 'b', faceUrl: '/public/assets/game/pieces/back-black.webp', isBack: true },
  ];

  const results = await page.evaluate(async (items) => {
    const THREE = await import('/node_modules/three/build/three.module.js');
    const canvas = document.getElementById('c');
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(256, 256, false);
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-0.50, 0.50, 0.50, -0.50, 0.1, 40);
    // Slight showcase angle (16 deg) reveals physical wooden foot, sidewall & recessed bevel clearly
    const tiltRad = THREE.MathUtils.degToRad(16);
    camera.position.set(0, Math.cos(tiltRad) * 8, Math.sin(tiltRad) * 8);
    camera.lookAt(0, -0.01, 0);

    scene.add(new THREE.HemisphereLight(0xfff9ee, 0x8f775c, 1.18));
    const key = new THREE.DirectionalLight(0xfff6e5, 1.08);
    key.position.set(-4.5, 15.0, -3.5);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xeef5f0, 0.52);
    fill.position.set(5.5, 9.0, 6.0);
    scene.add(fill);

    const loader = new THREE.TextureLoader();
    const loadTex = (url, isColor) =>
      new Promise((resolve, reject) => {
        loader.load(
          url,
          (t) => {
            t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            t.anisotropy = 8;
            t.needsUpdate = true;
            resolve(t);
          },
          undefined,
          reject,
        );
      });

    const [
      bodyRed, bodyBlack, bodyNormal, bodyRough, faceNormal, faceRough,
      kingBodyRed, kingBodyBlack, kingBodyNormal, kingBodyRough, kingFaceNormal, kingFaceRough,
    ] = await Promise.all([
      loadTex('/public/assets/game/pieces/body-red-albedo.webp', true),
      loadTex('/public/assets/game/pieces/body-black-albedo.webp', true),
      loadTex('/public/assets/game/pieces/body-normal.png', false),
      loadTex('/public/assets/game/pieces/body-roughness.png', false),
      loadTex('/public/assets/game/pieces/face-normal.png', false),
      loadTex('/public/assets/game/pieces/face-roughness.png', false),
      loadTex('/public/assets/game/pieces/master-general/body-red-albedo.webp', true),
      loadTex('/public/assets/game/pieces/master-general/body-black-albedo.webp', true),
      loadTex('/public/assets/game/pieces/master-general/body-normal.png', false),
      loadTex('/public/assets/game/pieces/master-general/body-roughness.png', false),
      loadTex('/public/assets/game/pieces/master-general/face-normal.png', false),
      loadTex('/public/assets/game/pieces/master-general/face-roughness.png', false),
    ]);
    for (const t of [bodyRed, bodyBlack, bodyNormal, bodyRough]) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
    }

    // Exact 8-zone LatheGeometry matching src/renderer/pieceMesh.ts
    const R = 0.43;
    const H = 0.265;
    const halfH = H / 2;
    const pts = [
      new THREE.Vector2(R * 0.86, -halfH),
      new THREE.Vector2(R * 0.94, -halfH),
      new THREE.Vector2(R * 0.985, -halfH + 0.032),
      new THREE.Vector2(R * 0.968, -halfH + 0.055),
      new THREE.Vector2(R * 1.0, -halfH + 0.095),
      new THREE.Vector2(R * 0.998, halfH - 0.07),
      new THREE.Vector2(R * 0.982, halfH - 0.025),
      new THREE.Vector2(R * 0.955, halfH),
      new THREE.Vector2(R * 0.935, halfH - 0.004),
      new THREE.Vector2(R * 0.92, halfH - 0.014),
    ];
    const bodyGeo = new THREE.LatheGeometry(pts, 64);
    bodyGeo.computeVertexNormals();
    const capGeo = new THREE.CircleGeometry(R * 0.924, 64);

    const rimMats = {
      w: new THREE.MeshStandardMaterial({
        map: bodyRed,
        normalMap: bodyNormal,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: bodyRough,
        roughness: 0.62,
        metalness: 0.02,
      }),
      b: new THREE.MeshStandardMaterial({
        map: bodyBlack,
        normalMap: bodyNormal,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: bodyRough,
        roughness: 0.64,
        metalness: 0.02,
      }),
    };
    const kingRimMats = {
      w: new THREE.MeshStandardMaterial({
        map: kingBodyRed,
        normalMap: kingBodyNormal,
        normalScale: new THREE.Vector2(0.38, 0.38),
        roughnessMap: kingBodyRough,
        roughness: 0.68,
        metalness: 0,
      }),
      b: new THREE.MeshStandardMaterial({
        map: kingBodyBlack,
        normalMap: kingBodyNormal,
        normalScale: new THREE.Vector2(0.38, 0.38),
        roughnessMap: kingBodyRough,
        roughness: 0.68,
        metalness: 0,
      }),
    };

    const output = [];
    for (const item of items) {
      const faceTex = await loadTex(item.faceUrl, true);
      const isMasterGeneral = item.masterGeneral === true;
      const faceMat = new THREE.MeshStandardMaterial({
        map: faceTex,
        normalMap: isMasterGeneral ? kingFaceNormal : faceNormal,
        normalScale: new THREE.Vector2(item.isBack ? 0.28 : 0.34, item.isBack ? 0.28 : 0.34),
        roughnessMap: item.isBack ? null : (isMasterGeneral ? kingFaceRough : faceRough),
        roughness: item.isBack ? 0.46 : (isMasterGeneral ? 0.64 : 0.52),
        metalness: item.isBack ? 0.03 : 0.0,
      });

      const grp = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, isMasterGeneral ? kingRimMats[item.side] : rimMats[item.side]);
      const cap = new THREE.Mesh(capGeo, faceMat);
      cap.rotation.x = -Math.PI / 2;
      cap.position.y = halfH - 0.0115;
      grp.add(body, cap);
      scene.add(grp);

      renderer.render(scene, camera);
      output.push({ out: item.out, dataUrl: canvas.toDataURL('image/png') });

      scene.remove(grp);
      faceMat.dispose();
      faceTex.dispose();
    }

    return output;
  }, jobs);

  for (const r of results) {
    const b64 = r.dataUrl.replace(/^data:image\/png;base64,/, '');
    writeFileSync(resolve(OUT_DIR, `${r.out}.png`), Buffer.from(b64, 'base64'));
  }
  console.log(`Rendered ${results.length} transparent 3D piece sprites to ${OUT_DIR}`);
} finally {
  await browser.close();
  server.close();
}
