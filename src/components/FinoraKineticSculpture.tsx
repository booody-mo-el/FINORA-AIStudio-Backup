import { useEffect, useMemo, useRef, useState, type MutableRefObject, type PointerEvent } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';

export type SculptureVariant = 'hero' | 'welcome' | 'empty' | 'loader';

export interface FinoraKineticSculptureProps {
  balanceRatio?: number;
  isOverBudget?: boolean;
  variant?: SculptureVariant;
  className?: string;
  interactive?: boolean;
}

interface RibbonSpec {
  points: THREE.Vector3[];
  closed: boolean;
  tubularSegments: number;
  radialSegments: number;
  width: number;
  thickness: number;
  widthVariation: number;
  lobeFreq: number;
  twistTurns: number;
  twistOffset: number;
  phase?: number;
}

function probeRuntimeTier(): {
  isSoftwareGl: boolean;
  isLowPower: boolean;
  webglSupported: boolean;
} {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) {
      return { isSoftwareGl: true, isLowPower: true, webglSupported: false };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    return {
      isSoftwareGl,
      isLowPower: isSoftwareGl || cores <= 2,
      webglSupported: true,
    };
  } catch {
    return { isSoftwareGl: true, isLowPower: true, webglSupported: false };
  }
}

/**
 * Generates a subtle procedural brushed-metal roughness micro-map so metallic
 * chrome and satin titanium surfaces catch realistic anisotropic streaks.
 */
function createBrushedRoughnessTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#888888';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y++) {
      const grain = 116 + Math.floor((Math.sin(y * 0.73) * 0.5 + Math.cos(y * 1.91) * 0.5) * 26);
      ctx.fillStyle = `rgb(${grain}, ${grain}, ${grain})`;
      ctx.fillRect(0, y, w, 1);
    }
    for (let i = 0; i < 120; i++) {
      const y = (i * 19) % h;
      const alpha = 0.04 + (i % 5) * 0.015;
      ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(40,40,40,${alpha})`;
      ctx.fillRect(0, y, w, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a seamless variable-width twisted metallic ribbon along a 3D spline
 * using parallel-transport (Bishop) frames so ribbons never pinch or flip.
 */
function createFlowingRibbonGeometry(spec: RibbonSpec): THREE.BufferGeometry {
  const {
    points,
    closed,
    tubularSegments,
    radialSegments,
    width,
    thickness,
    widthVariation,
    lobeFreq,
    twistTurns,
    twistOffset,
    phase = 0,
  } = spec;

  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal', 0.5);
  const ringCount = tubularSegments + 1;
  const vertCountPerRing = radialSegments + 1;

  const centers: THREE.Vector3[] = [];
  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i < ringCount; i++) {
    const u = i / tubularSegments;
    centers.push(curve.getPointAt(u));
    tangents.push(curve.getTangentAt(u).normalize());
  }

  const normals: THREE.Vector3[] = [];
  const binormals: THREE.Vector3[] = [];

  const firstTangent = tangents[0];
  const refUp =
    Math.abs(firstTangent.y) < 0.88
      ? new THREE.Vector3(0, 1, 0)
      : new THREE.Vector3(1, 0, 0);
  const n0 = new THREE.Vector3().crossVectors(refUp, firstTangent).normalize();
  const b0 = new THREE.Vector3().crossVectors(firstTangent, n0).normalize();
  normals.push(n0);
  binormals.push(b0);

  const rotQuat = new THREE.Quaternion();
  for (let i = 1; i < ringCount; i++) {
    rotQuat.setFromUnitVectors(tangents[i - 1], tangents[i]);
    const prevN = normals[i - 1].clone().applyQuaternion(rotQuat).normalize();
    const prevB = new THREE.Vector3().crossVectors(tangents[i], prevN).normalize();
    normals.push(prevN);
    binormals.push(prevB);
  }

  if (closed) {
    const lastN = normals[ringCount - 1];
    const startN = normals[0];
    const cosA = THREE.MathUtils.clamp(lastN.dot(startN), -1, 1);
    const cross = new THREE.Vector3().crossVectors(lastN, startN);
    const sinA = cross.dot(tangents[0]);
    const angleDiff = Math.atan2(sinA, cosA);

    for (let i = 0; i < ringCount; i++) {
      const u = i / tubularSegments;
      const correction = angleDiff * u;
      const c = Math.cos(correction);
      const s = Math.sin(correction);
      const n = normals[i];
      const b = binormals[i];
      const corrN = n.clone().multiplyScalar(c).addScaledVector(b, s).normalize();
      const corrB = new THREE.Vector3().crossVectors(tangents[i], corrN).normalize();
      normals[i] = corrN;
      binormals[i] = corrB;
    }
  }

  const positions = new Float32Array(ringCount * vertCountPerRing * 3);
  const uvs = new Float32Array(ringCount * vertCountPerRing * 2);
  const indices: number[] = [];

  const localPos = new THREE.Vector3();
  const worldPos = new THREE.Vector3();

  for (let i = 0; i < ringCount; i++) {
    const u = i / tubularSegments;
    const center = centers[i];
    const n = normals[i];
    const b = binormals[i];

    const endTaper = closed ? 1.0 : Math.pow(Math.sin(u * Math.PI), 0.65) * 0.86 + 0.14;
    const mod = 1 + widthVariation * Math.sin(u * Math.PI * 2 * lobeFreq + phase);
    const w = width * mod * endTaper;
    const th = thickness * (0.84 + 0.16 * mod) * endTaper;

    const twist = u * Math.PI * 2 * twistTurns + twistOffset;
    const ct = Math.cos(twist);
    const st = Math.sin(twist);

    for (let j = 0; j < vertCountPerRing; j++) {
      const v = j / radialSegments;
      const theta = v * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Sculpted aerodynamic blade cross-section: crisp edges with sculpted spine
      const localX = w * cosT;
      const localY = th * sinT * (1.0 - 0.28 * (cosT * cosT));

      const rx = localX * ct - localY * st;
      const ry = localX * st + localY * ct;

      localPos.copy(n).multiplyScalar(rx).addScaledVector(b, ry);
      worldPos.copy(center).add(localPos);

      const idx = i * vertCountPerRing + j;
      positions[idx * 3] = worldPos.x;
      positions[idx * 3 + 1] = worldPos.y;
      positions[idx * 3 + 2] = worldPos.z;

      uvs[idx * 2] = u * 4;
      uvs[idx * 2 + 1] = v;
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * vertCountPerRing + j;
      const b = (i + 1) * vertCountPerRing + j;
      const c = (i + 1) * vertCountPerRing + (j + 1);
      const d = i * vertCountPerRing + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function createGroundingDiscTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(6, 8, 7, 0.72)');
    grad.addColorStop(0.55, 'rgba(16, 18, 17, 0.28)');
    grad.addColorStop(1, 'rgba(16, 18, 17, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAmbientMotes(count: number): {
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
} {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const rad = 1.35 + Math.random() * 1.45;
    positions[i * 3] = Math.cos(angle) * rad;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 1.9;
    positions[i * 3 + 2] = Math.sin(angle) * rad;
    phases[i] = Math.random() * Math.PI * 2;
    sizes[i] = 7 + Math.random() * 11;
  }

  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uAccent: { value: new THREE.Color('#B7E36B') },
    },
    vertexShader: `
      attribute float aPhase;
      attribute float aSize;
      uniform float uTime;
      varying float vFade;
      varying float vMix;
      void main() {
        vec3 pos = position;
        float drift = uTime * 0.14 + aPhase;
        float cs = cos(drift * 0.4);
        float sn = sin(drift * 0.4);
        pos.xz = vec2(pos.x * cs - pos.z * sn, pos.x * sn + pos.z * cs);
        pos.y += sin(drift * 1.2) * 0.12;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        float dof = clamp(abs(mv.z + 5.1) / 2.0, 0.0, 1.0);
        vFade = mix(0.68, 0.24, dof) * (0.65 + 0.35 * sin(uTime * 1.4 + aPhase * 2.0));
        vMix = step(0.66, fract(aPhase * 1.37));
        gl_PointSize = aSize * (1.0 + dof * 1.2) * (4.2 / max(-mv.z, 1.4));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform vec3 uAccent;
      varying float vFade;
      varying float vMix;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float glow = exp(-d * d * 18.0);
        vec3 col = mix(vec3(0.945, 0.941, 0.910), uAccent, vMix);
        gl_FragColor = vec4(col, glow * vFade * 0.72);
      }
    `,
  });

  return { geometry, material };
}

interface VariantCameraPreset {
  camPos: [number, number, number];
  fov: number;
  baseYaw: number;
  basePitch: number;
  speedMult: number;
  scaleMult: number;
}

const VARIANT_PRESETS: Record<SculptureVariant, VariantCameraPreset> = {
  hero: {
    camPos: [0, 0.28, 5.25],
    fov: 34,
    baseYaw: 0.25,
    basePitch: 0.08,
    speedMult: 1.0,
    scaleMult: 1.0,
  },
  welcome: {
    camPos: [0.95, 0.62, 4.35],
    fov: 31,
    baseYaw: 0.65,
    basePitch: 0.16,
    speedMult: 0.85,
    scaleMult: 1.06,
  },
  empty: {
    camPos: [-0.55, 0.42, 5.75],
    fov: 33,
    baseYaw: -0.35,
    basePitch: 0.12,
    speedMult: 0.68,
    scaleMult: 0.94,
  },
  loader: {
    camPos: [0, 0.18, 5.55],
    fov: 33,
    baseYaw: 0.15,
    basePitch: 0.06,
    speedMult: 1.35,
    scaleMult: 0.96,
  },
};

// Reusable math scratch objects (zero GC allocations inside useFrame)
const _targetAccent = new THREE.Color();
const _targetLook = new THREE.Vector3(0, 0, 0);

interface SculptureStageProps {
  balanceRatio: number;
  isOverBudget: boolean;
  variant: SculptureVariant;
  interactive: boolean;
  isSoftwareGl: boolean;
  isLowPower: boolean;
  prefersReduced: boolean;
  pointerRef: MutableRefObject<{ x: number; y: number; hovered: boolean }>;
}

function SculptureScene({
  balanceRatio,
  isOverBudget,
  variant,
  interactive,
  isSoftwareGl,
  isLowPower,
  prefersReduced,
  pointerRef,
}: SculptureStageProps) {
  const { camera } = useThree();
  const preset = VARIANT_PRESETS[variant];

  const rootGroupRef = useRef<THREE.Group | null>(null);
  const chromeRibbonRef = useRef<THREE.Mesh | null>(null);
  const obsidianRibbonRef = useRef<THREE.Mesh | null>(null);
  const silverRibbonRef = useRef<THREE.Mesh | null>(null);
  const finArcRef = useRef<THREE.Mesh | null>(null);
  const filamentRef = useRef<THREE.Mesh | null>(null);
  const cradleRef = useRef<THREE.Mesh | null>(null);

  const filamentMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const rimLightRef = useRef<THREE.SpotLight | null>(null);
  const sweepLightRef = useRef<THREE.PointLight | null>(null);

  const chromeUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uAmp: { value: prefersReduced || isSoftwareGl ? 0 : 0.017 },
    }),
    [prefersReduced, isSoftwareGl]
  );

  // Build 6 bespoke procedural metallic geometries + brushed roughness map + atmospheric motes
  const assets = useMemo(() => {
    const segT = isLowPower ? 128 : 236;
    const segR = isLowPower ? 12 : 20;

    // 1. Primary Sweeping 3-Lobe Mirror-Chrome Flowing Loop
    const chromePts: THREE.Vector3[] = [];
    const chromeSteps = 52;
    for (let i = 0; i < chromeSteps; i++) {
      const t = (i / chromeSteps) * Math.PI * 2;
      const r = 1.2 + 0.35 * Math.cos(3 * t);
      const x = r * Math.cos(t) + 0.15 * Math.sin(2 * t);
      const y = 0.58 * Math.sin(3 * t + 0.35) + 0.18 * Math.cos(t);
      const z = r * Math.sin(t) * 0.78 + 0.3 * Math.cos(2 * t - 0.5);
      chromePts.push(new THREE.Vector3(x, y, z));
    }
    const chromeGeo = createFlowingRibbonGeometry({
      points: chromePts,
      closed: true,
      tubularSegments: segT,
      radialSegments: segR,
      width: 0.215,
      thickness: 0.042,
      widthVariation: 0.38,
      lobeFreq: 3,
      twistTurns: 1,
      twistOffset: 0.25,
    });

    // 2. Secondary Counter-Flowing Obsidian Titanium Ribbon
    const obsidianPts: THREE.Vector3[] = [];
    const obsSteps = 46;
    for (let i = 0; i < obsSteps; i++) {
      const t = (i / obsSteps) * Math.PI * 2;
      const r = 1.07 + 0.28 * Math.sin(2 * t + 0.75);
      const x = r * Math.cos(-t + 0.9) * 0.94;
      const y = 0.72 * Math.cos(2 * t - 0.35) + 0.13 * Math.sin(t);
      const z = r * Math.sin(-t + 0.9) * 0.88;
      obsidianPts.push(new THREE.Vector3(x, y, z));
    }
    const obsidianGeo = createFlowingRibbonGeometry({
      points: obsidianPts,
      closed: true,
      tubularSegments: isLowPower ? 112 : 196,
      radialSegments: segR,
      width: 0.165,
      thickness: 0.036,
      widthVariation: 0.32,
      lobeFreq: 2,
      twistTurns: 1,
      twistOffset: 1.15,
      phase: 0.8,
    });

    // 3. Tertiary Satin Champagne-Silver Equilibrium Ribbon
    const silverPts: THREE.Vector3[] = [];
    const silSteps = 42;
    for (let i = 0; i < silSteps; i++) {
      const t = (i / silSteps) * Math.PI * 2;
      const x = 0.96 * Math.cos(t + 0.35) + 0.22 * Math.cos(2 * t);
      const y = 0.45 * Math.sin(2 * t + 1.1) - 0.1 * Math.cos(t);
      const z = 0.88 * Math.sin(t + 0.35) - 0.16 * Math.sin(3 * t);
      silverPts.push(new THREE.Vector3(x, y, z));
    }
    const silverGeo = createFlowingRibbonGeometry({
      points: silverPts,
      closed: true,
      tubularSegments: isLowPower ? 96 : 168,
      radialSegments: isLowPower ? 10 : 16,
      width: 0.11,
      thickness: 0.025,
      widthVariation: 0.28,
      lobeFreq: 2,
      twistTurns: 1,
      twistOffset: -0.6,
    });

    // 4. Quaternary Asymmetric Sculpted Fin-Bevel Chrome Arc (open calligraphic sweep)
    const finPts: THREE.Vector3[] = [];
    const finSteps = 32;
    const finSpan = Math.PI * 1.05;
    for (let i = 0; i < finSteps; i++) {
      const u = i / (finSteps - 1);
      const a = -finSpan * 0.45 + u * finSpan;
      const rad = 1.46 + 0.14 * Math.sin(u * Math.PI);
      finPts.push(
        new THREE.Vector3(
          Math.cos(a) * rad * 0.92,
          0.42 * Math.sin(u * Math.PI * 1.4 - 0.35) + 0.24,
          Math.sin(a) * rad * 0.86
        )
      );
    }
    const finGeo = createFlowingRibbonGeometry({
      points: finPts,
      closed: false,
      tubularSegments: isLowPower ? 72 : 120,
      radialSegments: isLowPower ? 10 : 14,
      width: 0.092,
      thickness: 0.02,
      widthVariation: 0.18,
      lobeFreq: 1,
      twistTurns: 0.45,
      twistOffset: 0.3,
    });

    // 5. Precision Controlled Lime Equilibrium Flow Filament
    const filamentPts: THREE.Vector3[] = [];
    const filSteps = 40;
    for (let i = 0; i < filSteps; i++) {
      const t = (i / filSteps) * Math.PI * 2;
      const x = 0.79 * Math.sin(t) + 0.24 * Math.cos(2 * t + 0.3);
      const y = 0.69 * Math.cos(t + 0.4) + 0.16 * Math.sin(3 * t);
      const z = 0.74 * Math.sin(2 * t - 0.4);
      filamentPts.push(new THREE.Vector3(x, y, z));
    }
    const filamentGeo = createFlowingRibbonGeometry({
      points: filamentPts,
      closed: true,
      tubularSegments: isLowPower ? 88 : 156,
      radialSegments: 10,
      width: 0.038,
      thickness: 0.013,
      widthVariation: 0.24,
      lobeFreq: 3,
      twistTurns: 2,
      twistOffset: 0,
    });

    // 6. Open Architectural Meridian Cradle Arc
    const cradlePts: THREE.Vector3[] = [];
    const cradleSteps = 28;
    const arcSpan = Math.PI * 1.24;
    for (let i = 0; i < cradleSteps; i++) {
      const u = i / (cradleSteps - 1);
      const a = -arcSpan * 0.5 + u * arcSpan;
      const rad = 1.68;
      cradlePts.push(
        new THREE.Vector3(
          Math.cos(a) * rad,
          -0.69 + Math.sin(u * Math.PI) * 0.14,
          Math.sin(a) * rad * 0.85
        )
      );
    }
    const cradleGeo = createFlowingRibbonGeometry({
      points: cradlePts,
      closed: false,
      tubularSegments: isLowPower ? 64 : 104,
      radialSegments: 10,
      width: 0.056,
      thickness: 0.018,
      widthVariation: 0.1,
      lobeFreq: 1,
      twistTurns: 0.25,
      twistOffset: 0.4,
    });

    const brushedRoughnessTex = createBrushedRoughnessTexture();
    const groundingTex = isSoftwareGl ? createGroundingDiscTexture() : null;
    const motes = createAmbientMotes(isLowPower ? 16 : 36);

    return {
      chromeGeo,
      obsidianGeo,
      silverGeo,
      finGeo,
      filamentGeo,
      cradleGeo,
      brushedRoughnessTex,
      groundingTex,
      motes,
    };
  }, [isLowPower, isSoftwareGl]);

  useEffect(() => {
    return () => {
      assets.chromeGeo.dispose();
      assets.obsidianGeo.dispose();
      assets.silverGeo.dispose();
      assets.finGeo.dispose();
      assets.filamentGeo.dispose();
      assets.cradleGeo.dispose();
      assets.brushedRoughnessTex.dispose();
      assets.groundingTex?.dispose();
      assets.motes.geometry.dispose();
      assets.motes.material.dispose();
    };
  }, [assets]);

  const timeRef = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = prefersReduced ? 0 : (timeRef.current += dt * preset.speedMult);

    chromeUniforms.uTime.value = t;
    assets.motes.material.uniforms.uTime.value = t;

    // Smoothly transition financial equilibrium state (Balanced vs Over Limit)
    _targetAccent.setHex(isOverBudget ? 0xe07a5f : 0xb7e36b);
    assets.motes.material.uniforms.uAccent.value.lerp(_targetAccent, 1 - Math.exp(-3.2 * dt));

    if (filamentMatRef.current) {
      filamentMatRef.current.color.lerp(_targetAccent, 1 - Math.exp(-3.2 * dt));
      filamentMatRef.current.emissive.lerp(_targetAccent, 1 - Math.exp(-3.2 * dt));
      filamentMatRef.current.emissiveIntensity =
        prefersReduced ? 0.18 : 0.16 + 0.08 * Math.sin(t * 1.45);
    }
    if (rimLightRef.current) {
      rimLightRef.current.color.lerp(_targetAccent, 1 - Math.exp(-3.2 * dt));
    }
    if (sweepLightRef.current && !prefersReduced) {
      // Smoothly orbit a subtle specular light so metallic reflections glide organically across surfaces
      sweepLightRef.current.position.set(
        Math.cos(t * 0.42) * 3.6,
        1.4 + Math.sin(t * 0.35) * 0.9,
        Math.sin(t * 0.42) * 3.6
      );
      sweepLightRef.current.intensity = 2.4 + Math.sin(t * 0.85) * 0.45;
    }

    const group = rootGroupRef.current;
    if (group) {
      const pointer = interactive ? pointerRef.current : { x: 0, y: 0, hovered: false };
      const hoverScale = (pointer.hovered ? 1.032 : 1.0) * preset.scaleMult;

      // Calm continuous organic poise + subtle pointer response
      const baseYaw = (prefersReduced ? 0.35 : t * 0.095) + preset.baseYaw;
      const targetYaw = baseYaw + pointer.x * 0.34;
      const targetPitch =
        preset.basePitch +
        (prefersReduced ? 0 : Math.sin(t * 0.26) * 0.075) -
        pointer.y * 0.22;
      const targetRoll = (balanceRatio - 0.5) * 0.14;

      group.rotation.y = THREE.MathUtils.damp(group.rotation.y, targetYaw, 3.4, dt);
      group.rotation.x = THREE.MathUtils.damp(group.rotation.x, targetPitch, 3.4, dt);
      group.rotation.z = THREE.MathUtils.damp(group.rotation.z, targetRoll, 2.8, dt);

      const floatY = prefersReduced ? 0 : Math.sin(t * 0.65) * 0.048;
      group.position.y = THREE.MathUtils.damp(group.position.y, floatY, 4.0, dt);

      const s = THREE.MathUtils.damp(group.scale.x, hoverScale, 4.4, dt);
      group.scale.setScalar(s);
    }

    if (!prefersReduced) {
      if (chromeRibbonRef.current) {
        chromeRibbonRef.current.rotation.y = t * 0.048;
        chromeRibbonRef.current.rotation.z = Math.sin(t * 0.32) * 0.045;
      }
      if (obsidianRibbonRef.current) {
        obsidianRibbonRef.current.rotation.y = -t * 0.062;
        obsidianRibbonRef.current.rotation.x = Math.cos(t * 0.28) * 0.055;
      }
      if (silverRibbonRef.current) {
        silverRibbonRef.current.rotation.y = t * 0.076;
        silverRibbonRef.current.rotation.z = Math.cos(t * 0.36) * 0.06;
      }
      if (finArcRef.current) {
        finArcRef.current.rotation.y = -t * 0.052 + 0.55;
        finArcRef.current.rotation.z = Math.sin(t * 0.4) * 0.08;
      }
      if (filamentRef.current) {
        filamentRef.current.rotation.y = -t * 0.088;
        filamentRef.current.rotation.x = Math.sin(t * 0.42) * 0.07;
      }
      if (cradleRef.current) {
        cradleRef.current.rotation.y = Math.sin(t * 0.22) * 0.2 + 0.4;
      }
    }

    // Subtle smooth camera parallax & focal breathing
    const pointer = interactive ? pointerRef.current : { x: 0, y: 0, hovered: false };
    const breathZ = prefersReduced ? 0 : Math.sin(t * 0.38) * 0.14;
    const targetCamX = preset.camPos[0] + pointer.x * 0.36;
    const targetCamY = preset.camPos[1] + pointer.y * 0.2;
    const targetCamZ = preset.camPos[2] + breathZ;

    camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamX, 3.0, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamY, 3.0, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamZ, 2.6, dt);
    camera.lookAt(_targetLook);
  });

  const accentHex = isOverBudget ? '#E07A5F' : '#B7E36B';

  return (
    <>
      {/* Procedural Studio Softbox Environment (zero external HDR fetch) */}
      <Environment resolution={isSoftwareGl ? 64 : 256} frames={1}>
        <Lightformer
          form="rect"
          intensity={3.1}
          color="#F5F4EE"
          scale={[10, 2.2, 1]}
          position={[0, 5.2, 1.5]}
          rotation={[Math.PI / 2.3, 0, 0.2]}
        />
        <Lightformer
          form="rect"
          intensity={2.0}
          color="#DCE1D9"
          scale={[2.4, 8, 1]}
          position={[-5.5, 1.2, 2.2]}
          rotation={[0, Math.PI / 2.6, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.35}
          color="#B8BDB5"
          scale={[2.0, 6.5, 1]}
          position={[5.5, 0.5, -1.2]}
          rotation={[0, -Math.PI / 2.4, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.65}
          color={accentHex}
          scale={[6, 1.2, 1]}
          position={[-2.2, -1.8, -5.2]}
          rotation={[0.25, 0.35, 0]}
        />
        <Lightformer
          form="ring"
          intensity={0.48}
          color="#1D221E"
          scale={[8, 8, 1]}
          position={[0, -4.5, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
      </Environment>

      {/* Calibrated 3-point studio lighting rig + orbiting specular highlight */}
      <hemisphereLight args={['#F1F0E8', '#101211', 0.44]} />

      <directionalLight
        position={[4.6, 5.8, 4.2]}
        intensity={1.82}
        color="#F5F4EE"
        castShadow={!isSoftwareGl && !isLowPower}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={1}
        shadow-camera-far={18}
        shadow-camera-left={-3}
        shadow-camera-right={3}
        shadow-camera-top={3}
        shadow-camera-bottom={-3}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />

      <directionalLight position={[-4.5, 1.4, 3.0]} intensity={0.72} color="#929890" />

      <pointLight
        ref={sweepLightRef}
        position={[3.4, 1.4, 2.2]}
        intensity={2.4}
        distance={14}
        decay={2}
        color="#F7F6F0"
      />

      <spotLight
        ref={rimLightRef}
        position={[-3.2, -1.5, -3.6]}
        intensity={5.4}
        distance={15}
        angle={0.68}
        penumbra={0.85}
        decay={2}
        color="#B7E36B"
      />

      {/* FINORA KINETIC SCULPTURE */}
      <group ref={rootGroupRef}>
        {/* 1. Primary Mirror-Chrome Flowing Ribbon */}
        <mesh
          ref={chromeRibbonRef}
          geometry={assets.chromeGeo}
          castShadow={!isSoftwareGl && !isLowPower}
          receiveShadow={!isSoftwareGl && !isLowPower}
        >
          <meshPhysicalMaterial
            color="#EFEFE9"
            metalness={0.99}
            roughness={0.065}
            roughnessMap={assets.brushedRoughnessTex}
            anisotropy={0.88}
            anisotropyRotation={0.35}
            clearcoat={1.0}
            clearcoatRoughness={0.035}
            envMapIntensity={1.75}
            customProgramCacheKey={() => 'finora-chrome-ribbon-wave'}
            onBeforeCompile={(shader) => {
              shader.uniforms.uTime = chromeUniforms.uTime;
              shader.uniforms.uAmp = chromeUniforms.uAmp;
              shader.vertexShader =
                `
                uniform float uTime;
                uniform float uAmp;
                ` + shader.vertexShader;
              shader.vertexShader = shader.vertexShader.replace(
                '#include <begin_vertex>',
                `
                #include <begin_vertex>
                float ribbonWave = sin(position.x * 2.4 + position.y * 2.1 + uTime * 0.72) * cos(position.z * 2.2 - uTime * 0.56);
                transformed += normal * (ribbonWave * uAmp);
                `
              );
            }}
          />
        </mesh>

        {/* 2. Secondary Counter-Flowing Obsidian Titanium Ribbon */}
        <mesh
          ref={obsidianRibbonRef}
          geometry={assets.obsidianGeo}
          castShadow={!isSoftwareGl && !isLowPower}
          receiveShadow={!isSoftwareGl && !isLowPower}
        >
          <meshPhysicalMaterial
            color="#212622"
            metalness={0.93}
            roughness={0.25}
            roughnessMap={assets.brushedRoughnessTex}
            anisotropy={0.92}
            clearcoat={0.55}
            clearcoatRoughness={0.14}
            envMapIntensity={1.38}
          />
        </mesh>

        {/* 3. Tertiary Satin Silver Equilibrium Ribbon */}
        <mesh
          ref={silverRibbonRef}
          geometry={assets.silverGeo}
          castShadow={!isSoftwareGl && !isLowPower}
          receiveShadow={!isSoftwareGl && !isLowPower}
        >
          <meshPhysicalMaterial
            color="#AEB4AA"
            metalness={0.95}
            roughness={0.16}
            roughnessMap={assets.brushedRoughnessTex}
            anisotropy={0.82}
            clearcoat={0.8}
            clearcoatRoughness={0.09}
            envMapIntensity={1.45}
          />
        </mesh>

        {/* 4. Quaternary Asymmetric Sculpted Fin-Bevel Chrome Arc */}
        <mesh
          ref={finArcRef}
          geometry={assets.finGeo}
          castShadow={!isSoftwareGl && !isLowPower}
        >
          <meshPhysicalMaterial
            color="#DEDFD7"
            metalness={0.97}
            roughness={0.1}
            anisotropy={0.85}
            clearcoat={0.95}
            clearcoatRoughness={0.05}
            envMapIntensity={1.6}
          />
        </mesh>

        {/* 5. Controlled Lime Equilibrium Flow Filament */}
        <mesh ref={filamentRef} geometry={assets.filamentGeo}>
          <meshStandardMaterial
            ref={filamentMatRef}
            color="#B7E36B"
            metalness={0.82}
            roughness={0.2}
            emissive="#B7E36B"
            emissiveIntensity={0.18}
            envMapIntensity={1.25}
          />
        </mesh>

        {/* 6. Open Architectural Meridian Cradle */}
        <mesh ref={cradleRef} geometry={assets.cradleGeo}>
          <meshPhysicalMaterial
            color="#49504A"
            metalness={0.91}
            roughness={0.27}
            anisotropy={0.8}
            envMapIntensity={1.22}
          />
        </mesh>
      </group>

      {/* Restrained Depth-Layered Bokeh Micro-Motes */}
      {!prefersReduced && <points geometry={assets.motes.geometry} material={assets.motes.material} />}

      {/* Studio Grounding & Soft Contact Shadows */}
      {!isSoftwareGl && !isLowPower ? (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.78, 0]} receiveShadow>
            <circleGeometry args={[3.2, 48]} />
            <shadowMaterial transparent opacity={0.28} />
          </mesh>
          <ContactShadows
            position={[0, -1.79, 0]}
            opacity={0.45}
            scale={6.4}
            blur={2.5}
            far={3.6}
            resolution={256}
            frames={1}
            color="#050605"
          />
        </>
      ) : (
        assets.groundingTex && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.78, 0]}>
            <planeGeometry args={[3.8, 3.8]} />
            <meshBasicMaterial
              map={assets.groundingTex}
              transparent
              opacity={0.75}
              depthWrite={false}
            />
          </mesh>
        )
      )}
    </>
  );
}

export function SculptureSvgFallback({
  isOverBudget = false,
  className = 'h-[270px] sm:h-[310px]',
}: {
  isOverBudget?: boolean;
  className?: string;
}) {
  const accent = isOverBudget ? '#E07A5F' : '#B7E36B';
  return (
    <div className={`w-full ${className} flex items-center justify-center`}>
      <svg
        width="210"
        height="190"
        viewBox="0 0 210 190"
        fill="none"
        className="max-w-full max-h-full"
        aria-label="FINORA Kinetic Sculpture Emblem"
      >
        <defs>
          <linearGradient id="finora-chrome-ribbon" x1="25" y1="30" x2="185" y2="155" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F1F0E8" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#929890" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#F1F0E8" stopOpacity="0.85" />
          </linearGradient>
          <linearGradient id="finora-obsidian-ribbon" x1="35" y1="150" x2="175" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#303631" />
            <stop offset="50%" stopColor="#6E756D" />
            <stop offset="100%" stopColor="#262B27" />
          </linearGradient>
        </defs>
        <path
          d="M32 108C32 58 76 32 114 48C152 64 178 44 178 88C178 134 128 156 92 138C56 120 32 146 32 108Z"
          stroke="url(#finora-chrome-ribbon)"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d="M44 74C66 40 128 38 158 74C186 108 148 152 104 146C60 140 26 102 44 74Z"
          stroke="url(#finora-obsidian-ribbon)"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          d="M52 100C76 62 134 62 158 100C134 132 76 132 52 100Z"
          stroke={accent}
          strokeWidth="1.6"
          strokeOpacity="0.75"
        />
        <path
          d="M46 154C78 172 132 172 164 154"
          stroke="#4C534D"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export function FinoraKineticSculpture({
  balanceRatio = 0.5,
  isOverBudget = false,
  variant = 'hero',
  className,
  interactive = true,
}: FinoraKineticSculptureProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef({ x: 0, y: 0, hovered: false });

  const runtimeTier = useMemo(() => probeRuntimeTier(), []);
  const [prefersReduced, setPrefersReduced] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const [isVisible, setIsVisible] = useState(true);
  const [isTabActive, setIsTabActive] = useState(true);
  const [contextLost, setContextLost] = useState(!runtimeTier.webglSupported);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setPrefersReduced(mq.matches);
    mq.addEventListener('change', onChange);

    const onVisibility = () => setIsTabActive(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mq.removeEventListener('change', onChange);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Pause rendering when sculpture container scrolls outside viewport
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setIsVisible(entry.isIntersecting);
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    pointerRef.current.x = THREE.MathUtils.clamp(nx, -1, 1);
    pointerRef.current.y = THREE.MathUtils.clamp(ny, -1, 1);
    pointerRef.current.hovered = true;
  };

  const handlePointerLeave = () => {
    pointerRef.current.x = 0;
    pointerRef.current.y = 0;
    pointerRef.current.hovered = false;
  };

  const sizeClass =
    className ||
    (variant === 'hero'
      ? 'h-[270px] sm:h-[310px]'
      : variant === 'welcome'
        ? 'h-[190px] sm:h-[220px]'
        : variant === 'empty'
          ? 'h-[175px]'
          : 'h-[160px]');

  if (contextLost || !runtimeTier.webglSupported) {
    return <SculptureSvgFallback isOverBudget={isOverBudget} className={sizeClass} />;
  }

  const preset = VARIANT_PRESETS[variant];
  const isActive = isVisible && isTabActive;

  return (
    <div
      ref={wrapperRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative w-full ${sizeClass} select-none ${
        interactive ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
      }`}
      aria-label="Interactive 3D FINORA Kinetic Chrome Ribbon Sculpture"
    >
      {/* Soft optical vignette & subtle ambient glow behind sculpture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: isOverBudget
            ? 'radial-gradient(circle at 50% 48%, rgba(224,122,95,0.08) 0%, rgba(16,18,17,0) 68%)'
            : 'radial-gradient(circle at 50% 48%, rgba(183,227,107,0.075) 0%, rgba(241,240,232,0.025) 38%, rgba(16,18,17,0) 70%)',
        }}
      />

      <Canvas
        dpr={runtimeTier.isSoftwareGl ? 1 : runtimeTier.isLowPower ? [1, 1.25] : [1, 1.75]}
        shadows={!runtimeTier.isSoftwareGl && !runtimeTier.isLowPower}
        frameloop={isActive && !prefersReduced ? 'always' : 'demand'}
        camera={{ position: preset.camPos, fov: preset.fov, near: 0.1, far: 50 }}
        gl={{
          antialias: !runtimeTier.isSoftwareGl,
          alpha: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.12,
        }}
        onCreated={({ gl, scene }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          scene.fog = new THREE.FogExp2(0x101211, 0.028);

          const canvas = gl.domElement;
          const onLost = (ev: Event) => {
            ev.preventDefault();
            setContextLost(true);
          };
          const onRestored = () => {
            setContextLost(false);
          };
          canvas.addEventListener('webglcontextlost', onLost);
          canvas.addEventListener('webglcontextrestored', onRestored);
        }}
      >
        <SculptureScene
          balanceRatio={balanceRatio}
          isOverBudget={isOverBudget}
          variant={variant}
          interactive={interactive}
          isSoftwareGl={runtimeTier.isSoftwareGl}
          isLowPower={runtimeTier.isLowPower}
          prefersReduced={prefersReduced}
          pointerRef={pointerRef}
        />
      </Canvas>
    </div>
  );
}

export default FinoraKineticSculpture;
