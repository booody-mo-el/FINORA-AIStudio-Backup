import { memo, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import * as THREE from 'three';
import {
  getDevicePerformanceProfile,
  usePrefersReducedMotion,
  type PerformanceTier,
} from '../utils/devicePerformance';

export type SculptureVariant = 'hero' | 'welcome' | 'empty' | 'loader';

export interface FinoraKineticSculptureProps {
  balanceRatio?: number;
  isOverBudget?: boolean;
  variant?: SculptureVariant;
  className?: string;
  interactive?: boolean;
  active?: boolean;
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
  const scratchNormal = new THREE.Vector3();
  for (let i = 1; i < ringCount; i++) {
    rotQuat.setFromUnitVectors(tangents[i - 1], tangents[i]);
    const prevN = scratchNormal.copy(normals[i - 1]).applyQuaternion(rotQuat).normalize().clone();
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
      const nx = n.x * c + b.x * s;
      const ny = n.y * c + b.y * s;
      const nz = n.z * c + b.z * s;
      n.set(nx, ny, nz).normalize();
      b.crossVectors(tangents[i], n).normalize();
    }
  }

  const positions = new Float32Array(ringCount * vertCountPerRing * 3);
  const uvs = new Float32Array(ringCount * vertCountPerRing * 2);
  const indexCount = tubularSegments * radialSegments * 6;
  const indices =
    ringCount * vertCountPerRing > 65535
      ? new Uint32Array(indexCount)
      : new Uint16Array(indexCount);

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

  let ptr = 0;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * vertCountPerRing + j;
      const b = (i + 1) * vertCountPerRing + j;
      const c = (i + 1) * vertCountPerRing + (j + 1);
      const d = i * vertCountPerRing + (j + 1);
      indices[ptr++] = a;
      indices[ptr++] = b;
      indices[ptr++] = d;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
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

function createSculptureEnvironmentTexture(accentHex: string): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#262B27');
    bg.addColorStop(0.45, '#121513');
    bg.addColorStop(1, '#080A09');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const topSoftbox = ctx.createRadialGradient(w * 0.5, h * 0.14, 4, w * 0.5, h * 0.14, w * 0.42);
    topSoftbox.addColorStop(0, 'rgba(247, 246, 240, 0.96)');
    topSoftbox.addColorStop(0.45, 'rgba(241, 240, 232, 0.42)');
    topSoftbox.addColorStop(1, 'rgba(241, 240, 232, 0)');
    ctx.fillStyle = topSoftbox;
    ctx.fillRect(0, 0, w, h);

    const leftFill = ctx.createRadialGradient(w * 0.18, h * 0.46, 4, w * 0.18, h * 0.46, w * 0.28);
    leftFill.addColorStop(0, 'rgba(220, 225, 217, 0.78)');
    leftFill.addColorStop(1, 'rgba(220, 225, 217, 0)');
    ctx.fillStyle = leftFill;
    ctx.fillRect(0, 0, w, h);

    const rightFill = ctx.createRadialGradient(w * 0.84, h * 0.48, 4, w * 0.84, h * 0.48, w * 0.22);
    rightFill.addColorStop(0, 'rgba(184, 189, 181, 0.55)');
    rightFill.addColorStop(1, 'rgba(184, 189, 181, 0)');
    ctx.fillStyle = rightFill;
    ctx.fillRect(0, 0, w, h);

    const accentGlow = ctx.createRadialGradient(w * 0.36, h * 0.78, 2, w * 0.36, h * 0.78, w * 0.26);
    accentGlow.addColorStop(0, accentHex);
    accentGlow.addColorStop(1, 'rgba(16, 18, 17, 0)');
    ctx.globalAlpha = 0.38;
    ctx.fillStyle = accentGlow;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createStudioChromeMatcapTexture(): THREE.CanvasTexture {
  const size = 256;
  const cx = size / 2;
  const cy = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#141715';
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
    ctx.clip();

    const baseGrad = ctx.createLinearGradient(0, 0, size * 0.25, size);
    baseGrad.addColorStop(0, '#D8DBD4');
    baseGrad.addColorStop(0.28, '#6B726C');
    baseGrad.addColorStop(0.55, '#1D221E');
    baseGrad.addColorStop(0.8, '#3B423C');
    baseGrad.addColorStop(1, '#0C0E0D');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, size, size);

    const topBox = ctx.createRadialGradient(cx * 0.92, size * 0.22, 4, cx * 0.92, size * 0.22, size * 0.42);
    topBox.addColorStop(0, 'rgba(252, 251, 246, 0.98)');
    topBox.addColorStop(0.32, 'rgba(241, 240, 232, 0.62)');
    topBox.addColorStop(1, 'rgba(241, 240, 232, 0)');
    ctx.fillStyle = topBox;
    ctx.fillRect(0, 0, size, size);

    const leftRim = ctx.createRadialGradient(size * 0.18, cy * 0.95, 2, size * 0.18, cy * 0.95, size * 0.34);
    leftRim.addColorStop(0, 'rgba(226, 230, 223, 0.82)');
    leftRim.addColorStop(0.5, 'rgba(174, 180, 170, 0.28)');
    leftRim.addColorStop(1, 'rgba(174, 180, 170, 0)');
    ctx.fillStyle = leftRim;
    ctx.fillRect(0, 0, size, size);

    const horizon = ctx.createLinearGradient(0, cy * 0.92, 0, cy * 1.28);
    horizon.addColorStop(0, 'rgba(241, 240, 232, 0)');
    horizon.addColorStop(0.5, 'rgba(235, 237, 230, 0.42)');
    horizon.addColorStop(1, 'rgba(20, 23, 21, 0)');
    ctx.fillStyle = horizon;
    ctx.fillRect(0, 0, size, size);

    const rimBounce = ctx.createRadialGradient(size * 0.72, size * 0.8, 2, size * 0.72, size * 0.8, size * 0.32);
    rimBounce.addColorStop(0, 'rgba(183, 227, 107, 0.28)');
    rimBounce.addColorStop(1, 'rgba(183, 227, 107, 0)');
    ctx.fillStyle = rimBounce;
    ctx.fillRect(0, 0, size, size);

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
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

function buildSculptureGeometries(tier: PerformanceTier) {
  const isHighTier = tier === 'high';
  const isLowTier = tier === 'low';
  const segT = isLowTier ? 72 : isHighTier ? 196 : 112;
  const segR = isLowTier ? 9 : isHighTier ? 18 : 11;

  // 1. Primary Sweeping 3-Lobe Mirror-Chrome Flowing Loop
  const chromePts: THREE.Vector3[] = [];
  const chromeSteps = isLowTier ? 32 : 48;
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
  const obsSteps = isLowTier ? 28 : 42;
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
    tubularSegments: isLowTier ? 64 : isHighTier ? 168 : 104,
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
  const silSteps = isLowTier ? 26 : 38;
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
    tubularSegments: isLowTier ? 56 : isHighTier ? 144 : 88,
    radialSegments: isLowTier ? 8 : isHighTier ? 14 : 10,
    width: 0.11,
    thickness: 0.025,
    widthVariation: 0.28,
    lobeFreq: 2,
    twistTurns: 1,
    twistOffset: -0.6,
  });

  // 4. Quaternary Asymmetric Sculpted Fin-Bevel Chrome Arc
  const finPts: THREE.Vector3[] = [];
  const finSteps = isLowTier ? 20 : 30;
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
    tubularSegments: isLowTier ? 44 : isHighTier ? 104 : 68,
    radialSegments: isLowTier ? 8 : isHighTier ? 12 : 9,
    width: 0.092,
    thickness: 0.02,
    widthVariation: 0.18,
    lobeFreq: 1,
    twistTurns: 0.45,
    twistOffset: 0.3,
  });

  // 5. Precision Controlled Lime Equilibrium Flow Filament
  const filamentPts: THREE.Vector3[] = [];
  const filSteps = isLowTier ? 24 : 36;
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
    tubularSegments: isLowTier ? 48 : isHighTier ? 136 : 80,
    radialSegments: isLowTier ? 7 : 9,
    width: 0.038,
    thickness: 0.013,
    widthVariation: 0.24,
    lobeFreq: 3,
    twistTurns: 2,
    twistOffset: 0,
  });

  // 6. Open Architectural Meridian Cradle Arc
  const cradlePts: THREE.Vector3[] = [];
  const cradleSteps = isLowTier ? 18 : 26;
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
    tubularSegments: isLowTier ? 38 : isHighTier ? 92 : 58,
    radialSegments: isLowTier ? 7 : 9,
    width: 0.056,
    thickness: 0.018,
    widthVariation: 0.1,
    lobeFreq: 1,
    twistTurns: 0.25,
    twistOffset: 0.4,
  });

  return { chromeGeo, obsidianGeo, silverGeo, finGeo, filamentGeo, cradleGeo };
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

const _targetAccent = new THREE.Color();
const _targetLook = new THREE.Vector3(0, 0, 0);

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

export const FinoraKineticSculpture = memo(function FinoraKineticSculpture({
  balanceRatio = 0.5,
  isOverBudget = false,
  variant = 'hero',
  className,
  interactive = true,
  active = true,
}: FinoraKineticSculptureProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef({ x: 0, y: 0, hovered: false });
  const rectRef = useRef<DOMRect | null>(null);

  const runtimeProfile = useMemo(() => getDevicePerformanceProfile(), []);
  const prefersReduced = usePrefersReducedMotion();
  const [isVisible, setIsVisible] = useState(true);
  const [canvasReady, setCanvasReady] = useState(false);
  const [isTabActive, setIsTabActive] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  );
  const [contextLost, setContextLost] = useState(!runtimeProfile.webglSupported);

  const stateRef = useRef({
    balanceRatio,
    isOverBudget,
    interactive,
    active,
    isVisible: true,
    isTabActive: typeof document === 'undefined' ? true : document.visibilityState === 'visible',
    prefersReduced,
  });
  stateRef.current.balanceRatio = balanceRatio;
  stateRef.current.isOverBudget = isOverBudget;
  stateRef.current.interactive = interactive;
  stateRef.current.active = active;
  stateRef.current.isVisible = isVisible;
  stateRef.current.isTabActive = isTabActive;
  stateRef.current.prefersReduced = prefersReduced;

  const resumeRenderRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const onVisibility = () => {
      const vis = document.visibilityState === 'visible';
      setIsTabActive(vis);
      stateRef.current.isTabActive = vis;
      if (vis) resumeRenderRef.current?.();
    };
    const onInvalidateRect = () => {
      rectRef.current = null;
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('resize', onInvalidateRect, { passive: true });
    window.addEventListener('scroll', onInvalidateRect, { passive: true });

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onInvalidateRect);
      window.removeEventListener('scroll', onInvalidateRect);
    };
  }, []);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsVisible(entry.isIntersecting);
          stateRef.current.isVisible = entry.isIntersecting;
          if (entry.isIntersecting) resumeRenderRef.current?.();
        }
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (active && isVisible && isTabActive) {
      resumeRenderRef.current?.();
    }
  }, [active, isVisible, isTabActive]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || contextLost || !runtimeProfile.webglSupported) return;

    const preset = VARIANT_PRESETS[variant];
    const tier = runtimeProfile.tier;
    const isHighTier = tier === 'high';
    const isLowTier = tier === 'low';
    const isSoftwareGl = runtimeProfile.isSoftwareGl;

    let disposed = false;
    let rafId = 0;
    let syncTimerId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let resizeObserver: ResizeObserver | null = null;

    const disposables: Array<{ dispose: () => void }> = [];

    try {
      const width = Math.max(container.clientWidth || 320, 120);
      const height = Math.max(container.clientHeight || 260, 120);

      renderer = new THREE.WebGLRenderer({
        antialias: isHighTier && !isSoftwareGl,
        alpha: true,
        stencil: false,
        powerPreference: isHighTier ? 'high-performance' : 'default',
      });
      // Disable synchronous shader/program info-log GPU IPC roundtrips on first draw
      renderer.debug.checkShaderErrors = false;

      const maxDpr = isSoftwareGl || isLowTier ? 1 : isHighTier ? 1.5 : 1.2;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
      renderer.setSize(width, height);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.shadowMap.enabled = isHighTier && !isSoftwareGl;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';

      const onLost = (ev: Event) => {
        ev.preventDefault();
        if (!disposed) setContextLost(true);
      };
      const onRestored = () => {
        if (!disposed) setContextLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', onLost);
      renderer.domElement.addEventListener('webglcontextrestored', onRestored);
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      if (isHighTier) {
        scene.fog = new THREE.FogExp2(0x101211, 0.028);
      }

      const camera = new THREE.PerspectiveCamera(preset.fov, width / Math.max(height, 1), 0.1, 50);
      camera.position.set(preset.camPos[0], preset.camPos[1], preset.camPos[2]);
      camera.lookAt(_targetLook);

      const geos = buildSculptureGeometries(tier);
      disposables.push(
        geos.chromeGeo,
        geos.obsidianGeo,
        geos.silverGeo,
        geos.finGeo,
        geos.filamentGeo,
        geos.cradleGeo
      );

      const chromeUniforms = {
        uTime: { value: 0 },
        uAmp: { value: stateRef.current.prefersReduced || isLowTier ? 0 : 0.017 },
      };

      const brushedRoughnessTex = isHighTier ? createBrushedRoughnessTexture() : null;
      const chromeMatcapTex = !isHighTier ? createStudioChromeMatcapTexture() : null;
      const groundingTex = !isHighTier || isSoftwareGl ? createGroundingDiscTexture() : null;
      const envTex = isHighTier
        ? createSculptureEnvironmentTexture(stateRef.current.isOverBudget ? '#E07A5F' : '#B7E36B')
        : null;
      const motes = isHighTier ? createAmbientMotes(32) : null;

      if (brushedRoughnessTex) disposables.push(brushedRoughnessTex);
      if (chromeMatcapTex) disposables.push(chromeMatcapTex);
      if (groundingTex) disposables.push(groundingTex);
      if (envTex) {
        scene.environment = envTex;
        disposables.push(envTex);
      }
      if (motes) disposables.push(motes.geometry, motes.material);

      let rimLight: THREE.SpotLight | null = null;
      let sweepLight: THREE.PointLight | null = null;

      if (isHighTier) {
        const hemi = new THREE.HemisphereLight('#F1F0E8', '#101211', 0.44);
        scene.add(hemi);

        const dirKey = new THREE.DirectionalLight('#F5F4EE', 1.82);
        dirKey.position.set(4.6, 5.8, 4.2);
        if (!isSoftwareGl) {
          dirKey.castShadow = true;
          dirKey.shadow.mapSize.set(1024, 1024);
          dirKey.shadow.camera.near = 1;
          dirKey.shadow.camera.far = 18;
          dirKey.shadow.camera.left = -3;
          dirKey.shadow.camera.right = 3;
          dirKey.shadow.camera.top = 3;
          dirKey.shadow.camera.bottom = -3;
          dirKey.shadow.bias = -0.0004;
          dirKey.shadow.normalBias = 0.02;
        }
        scene.add(dirKey);

        const dirFill = new THREE.DirectionalLight('#929890', 0.72);
        dirFill.position.set(-4.5, 1.4, 3.0);
        scene.add(dirFill);

        sweepLight = new THREE.PointLight('#F7F6F0', 2.4, 14, 2);
        sweepLight.position.set(3.4, 1.4, 2.2);
        scene.add(sweepLight);

        rimLight = new THREE.SpotLight('#B7E36B', 5.4, 15, 0.68, 0.85, 2);
        rimLight.position.set(-3.2, -1.5, -3.6);
        scene.add(rimLight);
      }

      const chromeMat =
        isHighTier && brushedRoughnessTex
          ? (() => {
              const mat = new THREE.MeshPhysicalMaterial({
                color: '#EFEFE9',
                metalness: 0.99,
                roughness: 0.065,
                roughnessMap: brushedRoughnessTex,
                anisotropy: 0.88,
                anisotropyRotation: 0.35,
                clearcoat: 1.0,
                clearcoatRoughness: 0.035,
                envMapIntensity: 1.75,
              });
              mat.customProgramCacheKey = () => 'finora-chrome-ribbon-wave';
              mat.onBeforeCompile = (shader) => {
                shader.uniforms.uTime = chromeUniforms.uTime;
                shader.uniforms.uAmp = chromeUniforms.uAmp;
                shader.vertexShader = `uniform float uTime;\nuniform float uAmp;\n` + shader.vertexShader;
                shader.vertexShader = shader.vertexShader.replace(
                  '#include <begin_vertex>',
                  `#include <begin_vertex>\nfloat ribbonWave = sin(position.x * 2.4 + position.y * 2.1 + uTime * 0.72) * cos(position.z * 2.2 - uTime * 0.56);\ntransformed += normal * (ribbonWave * uAmp);`
                );
              };
              return mat;
            })()
          : new THREE.MeshMatcapMaterial({ color: '#F2F2EC', matcap: chromeMatcapTex });

      const obsidianMat =
        isHighTier && brushedRoughnessTex
          ? new THREE.MeshPhysicalMaterial({
              color: '#212622',
              metalness: 0.93,
              roughness: 0.25,
              roughnessMap: brushedRoughnessTex,
              anisotropy: 0.92,
              clearcoat: 0.55,
              clearcoatRoughness: 0.14,
              envMapIntensity: 1.38,
            })
          : new THREE.MeshMatcapMaterial({ color: '#3B423D', matcap: chromeMatcapTex });

      const silverMat =
        isHighTier && brushedRoughnessTex
          ? new THREE.MeshPhysicalMaterial({
              color: '#AEB4AA',
              metalness: 0.95,
              roughness: 0.16,
              roughnessMap: brushedRoughnessTex,
              anisotropy: 0.82,
              clearcoat: 0.8,
              clearcoatRoughness: 0.09,
              envMapIntensity: 1.45,
            })
          : new THREE.MeshMatcapMaterial({ color: '#B7BDB4', matcap: chromeMatcapTex });

      const finMat = isHighTier
        ? new THREE.MeshPhysicalMaterial({
            color: '#DEDFD7',
            metalness: 0.97,
            roughness: 0.1,
            anisotropy: 0.85,
            clearcoat: 0.95,
            clearcoatRoughness: 0.05,
            envMapIntensity: 1.6,
          })
        : new THREE.MeshMatcapMaterial({ color: '#E1E2DA', matcap: chromeMatcapTex });

      const filamentStdMat = isHighTier
        ? new THREE.MeshStandardMaterial({
            color: '#B7E36B',
            metalness: 0.82,
            roughness: 0.2,
            emissive: '#B7E36B',
            emissiveIntensity: 0.18,
            envMapIntensity: 1.25,
          })
        : null;
      const filamentMatcapMat = !isHighTier
        ? new THREE.MeshMatcapMaterial({ color: '#B7E36B', matcap: chromeMatcapTex })
        : null;
      const filamentMat = (filamentStdMat || filamentMatcapMat)!;

      const cradleMat = isHighTier
        ? new THREE.MeshStandardMaterial({
            color: '#49504A',
            metalness: 0.91,
            roughness: 0.26,
            envMapIntensity: 1.35,
          })
        : new THREE.MeshMatcapMaterial({ color: '#586059', matcap: chromeMatcapTex });

      disposables.push(chromeMat, obsidianMat, silverMat, finMat, filamentMat, cradleMat);

      const rootGroup = new THREE.Group();
      scene.add(rootGroup);

      const chromeMesh = new THREE.Mesh(geos.chromeGeo, chromeMat);
      chromeMesh.castShadow = isHighTier && !isSoftwareGl;
      chromeMesh.receiveShadow = isHighTier && !isSoftwareGl;
      rootGroup.add(chromeMesh);

      const obsidianMesh = new THREE.Mesh(geos.obsidianGeo, obsidianMat);
      obsidianMesh.castShadow = isHighTier && !isSoftwareGl;
      obsidianMesh.receiveShadow = isHighTier && !isSoftwareGl;
      rootGroup.add(obsidianMesh);

      const silverMesh = new THREE.Mesh(geos.silverGeo, silverMat);
      silverMesh.castShadow = isHighTier && !isSoftwareGl;
      silverMesh.receiveShadow = isHighTier && !isSoftwareGl;
      rootGroup.add(silverMesh);

      const finMesh = new THREE.Mesh(geos.finGeo, finMat);
      finMesh.castShadow = isHighTier && !isSoftwareGl;
      rootGroup.add(finMesh);

      const filamentMesh = new THREE.Mesh(geos.filamentGeo, filamentMat);
      rootGroup.add(filamentMesh);

      const cradleMesh = new THREE.Mesh(geos.cradleGeo, cradleMat);
      rootGroup.add(cradleMesh);

      if (!stateRef.current.prefersReduced && motes) {
        const motePoints = new THREE.Points(motes.geometry, motes.material);
        scene.add(motePoints);
      }

      if (isHighTier && !isSoftwareGl) {
        const shadowGeo = new THREE.CircleGeometry(3.2, 40);
        const shadowMat = new THREE.ShadowMaterial({ transparent: true, opacity: 0.28 });
        const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
        shadowMesh.rotation.x = -Math.PI / 2;
        shadowMesh.position.y = -1.78;
        shadowMesh.receiveShadow = true;
        scene.add(shadowMesh);
        disposables.push(shadowGeo, shadowMat);
      } else if (groundingTex) {
        const discGeo = new THREE.PlaneGeometry(3.8, 3.8);
        const discMat = new THREE.MeshBasicMaterial({
          map: groundingTex,
          transparent: true,
          opacity: 0.75,
          depthWrite: false,
        });
        const discMesh = new THREE.Mesh(discGeo, discMat);
        discMesh.rotation.x = -Math.PI / 2;
        discMesh.position.y = -1.78;
        scene.add(discMesh);
        disposables.push(discGeo, discMat);
      }

      const updateSize = () => {
        if (disposed || !renderer || !container) return;
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w <= 0 || h <= 0) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(updateSize);
        resizeObserver.observe(container);
      }

      let simTime = 0;
      let lastNow = performance.now();
      let lastRenderedNow = 0;
      let readySignaled = false;
      const minFrameGapMs = isHighTier ? 14.5 : 32;

      const stepScene = (dt: number) => {
        const st = stateRef.current;
        const freezeMotion = st.prefersReduced || isLowTier;
        const t = freezeMotion ? 0 : (simTime += dt * preset.speedMult);

        chromeUniforms.uTime.value = t;
        _targetAccent.setHex(st.isOverBudget ? 0xe07a5f : 0xb7e36b);

        if (motes) {
          motes.material.uniforms.uTime.value = t;
          motes.material.uniforms.uAccent.value.lerp(_targetAccent, 1 - Math.exp(-3.2 * dt));
        }

        if (filamentStdMat) {
          filamentStdMat.color.lerp(_targetAccent, 1 - Math.exp(-3.2 * dt));
          filamentStdMat.emissive.lerp(_targetAccent, 1 - Math.exp(-3.2 * dt));
          filamentStdMat.emissiveIntensity = freezeMotion ? 0.18 : 0.16 + 0.08 * Math.sin(t * 1.45);
        }
        if (filamentMatcapMat) {
          filamentMatcapMat.color.lerp(_targetAccent, 1 - Math.exp(-3.2 * dt));
        }
        if (rimLight) {
          rimLight.color.lerp(_targetAccent, 1 - Math.exp(-3.2 * dt));
        }
        if (sweepLight && !freezeMotion && isHighTier) {
          sweepLight.position.set(
            Math.cos(t * 0.42) * 3.6,
            1.4 + Math.sin(t * 0.35) * 0.9,
            Math.sin(t * 0.42) * 3.6
          );
          sweepLight.intensity = 2.4 + Math.sin(t * 0.85) * 0.45;
        }

        const pointer = st.interactive ? pointerRef.current : { x: 0, y: 0, hovered: false };
        const hoverScale = (pointer.hovered ? 1.032 : 1.0) * preset.scaleMult;
        const baseYaw = (freezeMotion ? 0.35 : t * 0.095) + preset.baseYaw;
        const targetYaw = baseYaw + pointer.x * 0.34;
        const targetPitch =
          preset.basePitch +
          (freezeMotion ? 0 : Math.sin(t * 0.26) * 0.075) -
          pointer.y * 0.22;
        const targetRoll = (st.balanceRatio - 0.5) * 0.14;

        rootGroup.rotation.y = THREE.MathUtils.damp(rootGroup.rotation.y, targetYaw, 3.4, dt);
        rootGroup.rotation.x = THREE.MathUtils.damp(rootGroup.rotation.x, targetPitch, 3.4, dt);
        rootGroup.rotation.z = THREE.MathUtils.damp(rootGroup.rotation.z, targetRoll, 2.8, dt);

        const floatY = freezeMotion ? 0 : Math.sin(t * 0.65) * 0.048;
        rootGroup.position.y = THREE.MathUtils.damp(rootGroup.position.y, floatY, 4.0, dt);

        const s = THREE.MathUtils.damp(rootGroup.scale.x, hoverScale, 4.4, dt);
        rootGroup.scale.setScalar(s);

        if (!freezeMotion) {
          chromeMesh.rotation.y = t * 0.048;
          chromeMesh.rotation.z = Math.sin(t * 0.32) * 0.045;
          obsidianMesh.rotation.y = -t * 0.062;
          obsidianMesh.rotation.x = Math.cos(t * 0.28) * 0.055;
          silverMesh.rotation.y = t * 0.076;
          silverMesh.rotation.z = Math.cos(t * 0.36) * 0.06;
          finMesh.rotation.y = -t * 0.052 + 0.55;
          finMesh.rotation.z = Math.sin(t * 0.4) * 0.08;
          filamentMesh.rotation.y = -t * 0.088;
          filamentMesh.rotation.x = Math.sin(t * 0.42) * 0.07;
          cradleMesh.rotation.y = Math.sin(t * 0.22) * 0.2 + 0.4;
        }

        const breathZ = freezeMotion ? 0 : Math.sin(t * 0.38) * 0.14;
        const targetCamX = preset.camPos[0] + pointer.x * 0.36;
        const targetCamY = preset.camPos[1] + pointer.y * 0.2;
        const targetCamZ = preset.camPos[2] + breathZ;

        camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamX, 3.0, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamY, 3.0, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamZ, 2.6, dt);
        camera.lookAt(_targetLook);
      };

      let slowRenderStreak = 0;
      let slowRenderThrottled = false;

      const renderOnce = (dt: number) => {
        if (disposed || !renderer) return;
        stepScene(dt);
        const t0 = performance.now();
        renderer.render(scene, camera);
        const renderMs = performance.now() - t0;
        if (readySignaled && !isHighTier && renderMs > 28) {
          slowRenderStreak += 1;
          if (slowRenderStreak >= 2) {
            slowRenderThrottled = true;
          }
        } else {
          slowRenderStreak = 0;
        }
        if (!readySignaled) {
          readySignaled = true;
          setCanvasReady(true);
        }
      };

      const shouldKeepLooping = () => {
        const st = stateRef.current;
        return (
          st.active &&
          st.isVisible &&
          st.isTabActive &&
          !st.prefersReduced &&
          !isLowTier &&
          !isSoftwareGl &&
          !slowRenderThrottled
        );
      };

      const scheduleNextLoopFrame = (frameStartedAt: number) => {
        if (disposed || !shouldKeepLooping() || !renderer) return;
        const rawGl = renderer.getContext() as WebGL2RenderingContext;
        if (!isHighTier && typeof rawGl.fenceSync === 'function') {
          const sync = rawGl.fenceSync(rawGl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          rawGl.flush();
          if (sync) {
            const poll = () => {
              if (disposed) {
                rawGl.deleteSync(sync);
                return;
              }
              const status = rawGl.getSyncParameter(sync, rawGl.SYNC_STATUS);
              if (status === rawGl.UNSIGNALED) {
                syncTimerId = window.setTimeout(poll, 6);
              } else {
                rawGl.deleteSync(sync);
                const gpuRoundtripMs = performance.now() - frameStartedAt;
                if (readySignaled && gpuRoundtripMs > 55) {
                  slowRenderStreak += 1;
                  if (slowRenderStreak >= 2) {
                    slowRenderThrottled = true;
                    return;
                  }
                }
                if (!disposed && shouldKeepLooping()) {
                  rafId = requestAnimationFrame(loop);
                }
              }
            };
            syncTimerId = window.setTimeout(poll, 4);
            return;
          }
        }
        rafId = requestAnimationFrame(loop);
      };

      const loop = (now: number) => {
        if (disposed) return;
        rafId = 0;

        if (!shouldKeepLooping()) {
          return;
        }

        if (lastRenderedNow === 0 || now - lastRenderedNow >= minFrameGapMs) {
          const dt = Math.min((now - lastNow) / 1000, 0.05);
          lastNow = now;
          lastRenderedNow = now;
          const startedAt = performance.now();
          renderOnce(Math.max(dt, 0.016));
          scheduleNextLoopFrame(startedAt);
          return;
        }

        if (!disposed && shouldKeepLooping()) {
          rafId = requestAnimationFrame(loop);
        }
      };

      const startLoopOrRenderSingle = () => {
        if (disposed) return;
        const st = stateRef.current;
        if (!st.active || !st.isVisible || !st.isTabActive) return;

        if (shouldKeepLooping()) {
          if (rafId === 0) {
            lastNow = performance.now();
            rafId = requestAnimationFrame(loop);
          }
        } else {
          // Low-tier / reduced-motion / software GL: render 1 crisp static frame without flooding the GPU queue
          renderOnce(0.016);
        }
      };

      resumeRenderRef.current = startLoopOrRenderSingle;

      const kickStart = () => {
        if (disposed || !renderer) return;
        if (isHighTier && typeof renderer.compileAsync === 'function' && !isSoftwareGl) {
          renderer
            .compileAsync(scene, camera)
            .then(() => {
              if (!disposed) startLoopOrRenderSingle();
            })
            .catch(() => {
              if (!disposed) startLoopOrRenderSingle();
            });
        } else {
          rafId = requestAnimationFrame(() => {
            rafId = 0;
            startLoopOrRenderSingle();
          });
        }
      };

      kickStart();

      return () => {
        disposed = true;
        resumeRenderRef.current = null;
        cancelAnimationFrame(rafId);
        clearTimeout(syncTimerId);
        resizeObserver?.disconnect();

        for (const item of disposables) {
          item.dispose();
        }
        scene.environment = null;
        scene.clear();

        if (renderer) {
          renderer.domElement.removeEventListener('webglcontextlost', onLost);
          renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
          renderer.renderLists?.dispose?.();
          renderer.dispose();
          if (renderer.domElement.parentNode === container) {
            container.removeChild(renderer.domElement);
          }
        }
      };
    } catch {
      setContextLost(true);
      return;
    }
  }, [variant, contextLost, runtimeProfile]);

  const handlePointerEnter = (e: PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    rectRef.current = e.currentTarget.getBoundingClientRect();
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const rect = rectRef.current || e.currentTarget.getBoundingClientRect();
    rectRef.current = rect;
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

  if (contextLost || !runtimeProfile.webglSupported) {
    return <SculptureSvgFallback isOverBudget={isOverBudget} className={sizeClass} />;
  }

  return (
    <div
      ref={wrapperRef}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative w-full ${sizeClass} select-none ${
        interactive ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
      }`}
      aria-label="Interactive 3D FINORA Kinetic Chrome Ribbon Sculpture"
    >
      {/* Keep crisp SVG emblem visible while WebGL shaders prepare asynchronously */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
          canvasReady ? 'opacity-0' : 'opacity-85'
        }`}
      >
        <SculptureSvgFallback isOverBudget={isOverBudget} className="h-full" />
      </div>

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

      <div
        ref={mountRef}
        className={`w-full h-full transition-opacity duration-300 ${
          canvasReady ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
});

export default FinoraKineticSculpture;
