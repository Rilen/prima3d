"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { layoutCopies, type ParsedStl } from "@/lib/slicer/stl-slicer";
import { CUBEX_BED } from "@/lib/bfb/cubex-profiles";

/**
 * Preview interativo da peça (three.js vanilla + STL geometry + OrbitControls).
 * Mesa 230 x 270 mm desenhada na escala real; STL é Z-up, three.js é Y-up.
 * Quando há mais de uma cópia, as peças são repetidas na mesma grade usada
 * pelo fatiador.
 */
export default function ModelViewer3D({
  stl,
  copies = 1,
}: {
  stl: ParsedStl | null;
  copies?: number;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [unsupported, setUnsupported] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !stl) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setUnsupported(true);
      return;
    }

    const width = mount.clientWidth || 640;
    const height = mount.clientHeight || 420;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#f8fafc");

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 5000);

    // --- Mesa da CubeX ---
    const bedGeom = new THREE.PlaneGeometry(CUBEX_BED.width, CUBEX_BED.depth);
    const bedMat = new THREE.MeshStandardMaterial({
      color: "#e5eaf1",
      roughness: 1,
      metalness: 0,
    });
    const bed = new THREE.Mesh(bedGeom, bedMat);
    bed.rotation.x = -Math.PI / 2;
    bed.position.y = -0.15;
    scene.add(bed);

    const gridPositions: number[] = [];
    const step = 10;
    for (let x = -CUBEX_BED.width / 2; x <= CUBEX_BED.width / 2; x += step) {
      gridPositions.push(x, 0.01, -CUBEX_BED.depth / 2, x, 0.01, CUBEX_BED.depth / 2);
    }
    for (let z = -CUBEX_BED.depth / 2; z <= CUBEX_BED.depth / 2; z += step) {
      gridPositions.push(-CUBEX_BED.width / 2, 0.01, z, CUBEX_BED.width / 2, 0.01, z);
    }
    const gridGeom = new THREE.BufferGeometry();
    gridGeom.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(gridPositions, 3),
    );
    const gridMat = new THREE.LineBasicMaterial({
      color: "#cbd5e1",
      transparent: true,
      opacity: 0.7,
    });
    const grid = new THREE.LineSegments(gridGeom, gridMat);
    scene.add(grid);

    // --- Peça (uma malha por cópia, geometria compartilhada) ---
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(stl.positions.slice(), 3),
    );
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    const bbox = geometry.boundingBox;
    if (bbox) {
      const center = bbox.getCenter(new THREE.Vector3());
      geometry.translate(-center.x, -center.y, -center.z);
    }
    geometry.computeBoundingSphere();

    const material = new THREE.MeshStandardMaterial({
      color: "#3b82f6",
      roughness: 0.5,
      metalness: 0.08,
      flatShading: false,
    });

    const arrangement = layoutCopies({
      copies,
      width: stl.bounds.max.x - stl.bounds.min.x,
      depth: stl.bounds.max.y - stl.bounds.min.y,
      bedWidth: CUBEX_BED.width,
      bedDepth: CUBEX_BED.depth,
    });

    const meshes: THREE.Mesh[] = [];
    for (const offset of arrangement.offsets) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.rotation.x = -Math.PI / 2; // Z-up (STL) -> Y-up (three.js)
      const rotatedBox = new THREE.Box3().setFromObject(mesh);
      // Mesa centrada na origem: X do STL -> X; Y do STL -> -Z.
      mesh.position.set(offset.x, -rotatedBox.min.y, -offset.y);
      scene.add(mesh);
      meshes.push(mesh);
    }

    const modelBox = new THREE.Box3();
    for (const mesh of meshes) modelBox.expandByObject(mesh);
    const modelSize = modelBox.getSize(new THREE.Vector3());

    // --- Luzes ---
    const hemi = new THREE.HemisphereLight(0xffffff, 0xbfdbfe, 1.6);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 1.9);
    key.position.set(160, 260, 180);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.7);
    fill.position.set(-180, 120, -140);
    scene.add(fill);

    // --- Câmera ajustada ao modelo ---
    const span = Math.max(
      modelSize.x,
      modelSize.y,
      modelSize.z,
      CUBEX_BED.width * 0.5,
    );
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const distance = (span / Math.tan(fov / 2)) * 1.25;
    camera.position.set(distance * 0.62, distance * 0.55, distance * 0.78);
    camera.near = Math.max(0.1, span / 500);
    camera.far = span * 40;
    camera.updateProjectionMatrix();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, modelSize.y / 2, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = span * 0.25;
    controls.maxDistance = span * 6;
    controls.maxPolarAngle = Math.PI / 2 + 0.15;
    controls.update();

    let raf = 0;
    const animate = () => {
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    animate();

    const observer = new ResizeObserver(() => {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    observer.observe(mount);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      controls.dispose();
      for (const mesh of meshes) scene.remove(mesh);
      geometry.dispose();
      material.dispose();
      bedGeom.dispose();
      bedMat.dispose();
      gridGeom.dispose();
      gridMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [stl, copies]);

  return (
    <div className="relative h-[380px] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
      <div ref={mountRef} className="h-full w-full" />

      {!stl && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-sm ring-1 ring-slate-200">
            <svg
              width="26"
              height="26"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
              <path d="m4 7.5 8 4.5 8-4.5" />
              <path d="M12 12v9" />
            </svg>
          </div>
          <p className="text-sm font-medium text-slate-600">
            Envie um STL para visualizar a peça
          </p>
          <p className="text-xs text-slate-400">
            Arraste para girar · role para dar zoom
          </p>
        </div>
      )}

      {unsupported && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/90 px-6 text-center text-sm text-slate-600">
          Seu navegador não suporta WebGL. A conversão continua disponível.
        </div>
      )}

      {stl && (
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-white/90 px-2.5 py-1.5 text-[11px] font-medium text-slate-500 shadow-sm ring-1 ring-slate-200">
          Mesa {CUBEX_BED.width} × {CUBEX_BED.depth} mm · escala real
          {copies > 1 && ` · ${copies} cópias`}
        </div>
      )}
    </div>
  );
}
