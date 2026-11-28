import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';

export interface FinoraKineticSculptureProps {
  balanceRatio: number;
  isOverBudget: boolean;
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

function probeRuntimeTier(): { isSoftwareGl: boolean; isLowPower: boolean; webglSupported: boolean } {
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

  // Parallel transport frame propagation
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

  // Eliminate holonomy seam twist on closed loops so start & end align identically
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

    // Smooth organic width & thickness modulation along the ribbon flow
    const endTaper = closed ? 1.0 : Math.sin(u * Math.PI) * 0.72 + 0.28;
    const mod = 1 + widthVariation * Math.sin(u * Math.PI * 2 * lobeFreq + phase);
    const w = width * mod * endTaper;
    const th = thickness * (0.85 + 0.15 * mod) * endTaper;

    const twist = u * Math.PI * 2 * twistTurns + twistOffset;
    const ct = Math.cos(twist);
    const st = Math.sin(twist);

    for (let j = 0; j < vertCountPerRing; j++) {
      const v = j / radialSegments;
      const theta = v * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Sculpted aerodynamic blade cross-section: crisp edges with curved metallic face
      const localX = w * cosT;
      const localY = th * sinT * (1.0 - 0.24 * (cosT * cosT));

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

// Reusable math scratch objects (zero GC allocations inside useFrame)
const _targetAccent = new THREE.Color();
const _targetLook = new THREE.Vector3(0, 0, 0);

interface SculptureStageProps {
  balanceRatio: number;
  isOverBudget: boolean;
  isSoftwareGl: boolean;
  isLowPower: boolean;
  prefersReduced: boolean;
  pointerRef: React.MutableRefObject<{ x: number; y: number; hovered: boolean }>;
}

function SculptureScene({
  balanceRatio,
  isOverBudget,
  isSoftwareGl,
  isLowPower,
  prefersReduced,
  pointerRef,
}: SculptureStageProps) {
  const { camera } = useThree();

  const rootGroupRef = useRef<THREE.Group | null>(null);
  const chromeRibbonRef = useRef<THREE.Mesh | null>(null);
  const obsidianRibbonRef = useRef<THREE.Mesh | null>(null);
  const silverRibbonRef = useRef<THREE.Mesh | null>(null);
  const filamentRef = useRef<THREE.Mesh | null>(null);
  const cradleRef = useRef<THREE.Mesh | null>(null);

  const filamentMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const rimLightRef = useRef<THREE.SpotLight | null>(null);

  const chromeUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uAmp: { value: prefersReduced || isSoftwareGl ? 0 : 0.015 },
    }),
    [prefersReduced, isSoftwareGl]
  );

  // Build 5 bespoke procedural metallic geometries
  const geometries = useMemo(() => {
    const segT = isLowPower ? 128 : 220;
    const segR = isLowPower ? 12 : 18;

    // 1. Primary Sweeping 3-Lobe Flowing Chrome Loop
    const chromePts: THREE.Vector3[] = [];
    const chromeSteps = 48;
    for (let i = 0; i < chromeSteps; i++) {
      const t = (i / chromeSteps) * Math.PI * 2;
      const r = 1.18 + 0.34 * Math.cos(3 * t);
      const x = r * Math.cos(t) + 0.14 * Math.sin(2 * t);
      const y = 0.56 * Math.sin(3 * t + 0.4) + 0.18 * Math.cos(t);
      const z = r * Math.sin(t) * 0.78 + 0.28 * Math.cos(2 * t - 0.5);
      chromePts.push(new THREE.Vector3(x, y, z));
    }
    const chromeGeo = createFlowingRibbonGeometry({
      points: chromePts,
      closed: true,
      tubularSegments: segT,
      radialSegments: segR,
      width: 0.21,
      thickness: 0.042,
      widthVariation: 0.36,
      lobeFreq: 3,
      twistTurns: 1,
      twistOffset: 0.25,
    });

    // 2. Secondary Counter-Flowing Obsidian Titanium Ribbon
    const obsidianPts: THREE.Vector3[] = [];
    const obsSteps = 44;
    for (let i = 0; i < obsSteps; i++) {
      const t = (i / obsSteps) * Math.PI * 2;
      const r = 1.06 + 0.28 * Math.sin(2 * t + 0.7);
      const x = r * Math.cos(-t + 0.9) * 0.92;
      const y = 0.72 * Math.cos(2 * t - 0.35) + 0.12 * Math.sin(t);
      const z = r * Math.sin(-t + 0.9) * 0.88;
      obsidianPts.push(new THREE.Vector3(x, y, z));
    }
    const obsidianGeo = createFlowingRibbonGeometry({
      points: obsidianPts,
      closed: true,
      tubularSegments: isLowPower ? 112 : 184,
      radialSegments: segR,
      width: 0.16,
      thickness: 0.036,
      widthVariation: 0.3,
      lobeFreq: 2,
      twistTurns: 1,
      twistOffset: 1.1,
      phase: 0.8,
    });

    // 3. Tertiary Satin Silver Equilibrium Ribbon
    const silverPts: THREE.Vector3[] = [];
    const silSteps = 40;
    for (let i = 0; i < silSteps; i++) {
      const t = (i / silSteps) * Math.PI * 2;
      const x = 0.96 * Math.cos(t + 0.35) + 0.22 * Math.cos(2 * t);
      const y = 0.44 * Math.sin(2 * t + 1.1) - 0.1 * Math.cos(t);
      const z = 0.88 * Math.sin(t + 0.35) - 0.16 * Math.sin(3 * t);
      silverPts.push(new THREE.Vector3(x, y, z));
    }
    const silverGeo = createFlowingRibbonGeometry({
      points: silverPts,
      closed: true,
      tubularSegments: isLowPower ? 96 : 160,
      radialSegments: isLowPower ? 10 : 14,
      width: 0.105,
      thickness: 0.025,
      widthVariation: 0.28,
      lobeFreq: 2,
      twistTurns: 1,
      twistOffset: -0.6,
    });

    // 4. Precision Controlled Lime-Infused Flow Filament
    const filamentPts: THREE.Vector3[] = [];
    const filSteps = 36;
    for (let i = 0; i < filSteps; i++) {
      const t = (i / filSteps) * Math.PI * 2;
      const x = 0.78 * Math.sin(t) + 0.24 * Math.cos(2 * t + 0.3);
      const y = 0.68 * Math.cos(t + 0.4) + 0.16 * Math.sin(3 * t);
      const z = 0.74 * Math.sin(2 * t - 0.4);
      filamentPts.push(new THREE.Vector3(x, y, z));
    }
    const filamentGeo = createFlowingRibbonGeometry({
      points: filamentPts,
      closed: true,
      tubularSegments: isLowPower ? 88 : 144,
      radialSegments: 10,
      width: 0.042,
      thickness: 0.014,
      widthVariation: 0.22,
      lobeFreq: 3,
      twistTurns: 2,
      twistOffset: 0,
    });

    // 5. Open Architectural Meridian Cradle Arc (215 deg open sweep)
    const cradlePts: THREE.Vector3[] = [];
    const cradleSteps = 28;
    const arcSpan = Math.PI * 1.2;
    for (let i = 0; i < cradleSteps; i++) {
      const u = i / (cradleSteps - 1);
      const a = -arcSpan * 0.5 + u * arcSpan;
      const rad = 1.66;
      cradlePts.push(
        new THREE.Vector3(
          Math.cos(a) * rad,
          -0.68 + Math.sin(u * Math.PI) * 0.14,
          Math.sin(a) * rad * 0.85
        )
      );
    }
    const cradleGeo = createFlowingRibbonGeometry({
      points: cradlePts,
      closed: false,
      tubularSegments: isLowPower ? 64 : 100,
      radialSegments: 10,
      width: 0.055,
      thickness: 0.018,
      widthVariation: 0.1,
      lobeFreq: 1,
      twistTurns: 0.25,
      twistOffset: 0.4,
    });

    const groundingTex = isSoftwareGl ? createGroundingDiscTexture() : null;

    return {
      chromeGeo,
      obsidianGeo,
      silverGeo,
      filamentGeo,
      cradleGeo,
      groundingTex,
    };
  }, [isLowPower, isSoftwareGl]);

  useEffect(() => {
    return () => {
      geometries.chromeGeo.dispose();
      geometries.obsidianGeo.dispose();
      geometries.silverGeo.dispose();
      geometries.filamentGeo.dispose();
      geometries.cradleGeo.dispose();
      geometries.groundingTex?.dispose();
    };
  }, [geometries]);

  const timeRef = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = prefersReduced ? 0 : (timeRef.current += dt);

    chromeUniforms.uTime.value = t;

    // Smoothly transition financial equilibrium state (Balanced vs Over Limit)
    _targetAccent.setHex(isOverBudget ? 0xe07a5f : 0xb7e36b);
    if (filamentMatRef.current) {
      filamentMatRef.current.color.lerp(_targetAccent, 1 - Math.exp(-3.2 * dt));
      filamentMatRef.current.emissive.lerp(_targetAccent, 1 - Math.exp(-3.2 * dt));
    }
    if (rimLightRef.current) {
      rimLightRef.current.color.lerp(_targetAccent, 1 - Math.exp(-3.2 * dt));
    }

    const group = rootGroupRef.current;
    if (group) {
      const pointer = pointerRef.current;
      const hoverScale = pointer.hovered ? 1.028 : 1.0;

      // Calm continuous organic poise + subtle pointer response
      const baseYaw = prefersReduced ? 0.35 : t * 0.095;
      const targetYaw = baseYaw + pointer.x * 0.32;
      const targetPitch = (prefersReduced ? 0.08 : Math.sin(t * 0.26) * 0.07) - pointer.y * 0.2;
      const targetRoll = (balanceRatio - 0.5) * 0.14;

      group.rotation.y = THREE.MathUtils.damp(group.rotation.y, targetYaw, 3.6, dt);
      group.rotation.x = THREE.MathUtils.damp(group.rotation.x, targetPitch, 3.6, dt);
      group.rotation.z = THREE.MathUtils.damp(group.rotation.z, targetRoll, 2.8, dt);

      const floatY = prefersReduced ? 0 : Math.sin(t * 0.65) * 0.045;
      group.position.y = THREE.MathUtils.damp(group.position.y, floatY, 4.0, dt);

      const s = THREE.MathUtils.damp(group.scale.x, hoverScale, 4.5, dt);
      group.scale.setScalar(s);
    }

    if (!prefersReduced) {
      if (chromeRibbonRef.current) {
        chromeRibbonRef.current.rotation.y = t * 0.045;
        chromeRibbonRef.current.rotation.z = Math.sin(t * 0.32) * 0.04;
      }
      if (obsidianRibbonRef.current) {
        obsidianRibbonRef.current.rotation.y = -t * 0.06;
        obsidianRibbonRef.current.rotation.x = Math.cos(t * 0.28) * 0.05;
      }
      if (silverRibbonRef.current) {
        silverRibbonRef.current.rotation.y = t * 0.075;
        silverRibbonRef.current.rotation.z = Math.cos(t * 0.36) * 0.06;
      }
      if (filamentRef.current) {
        filamentRef.current.rotation.y = -t * 0.085;
        filamentRef.current.rotation.x = Math.sin(t * 0.4) * 0.07;
      }
      if (cradleRef.current) {
        cradleRef.current.rotation.y = Math.sin(t * 0.22) * 0.18 + 0.4;
      }
    }

    // Subtle smooth camera parallax breathing
    const targetCamX = pointerRef.current.x * 0.34;
    const targetCamY = 0.28 + pointerRef.current.y * 0.18;
    camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamX, 3.2, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamY, 3.2, dt);
    camera.lookAt(_targetLook);
  });

  const accentHex = isOverBudget ? '#E07A5F' : '#B7E36B';

  return (
    <>
      {/* Procedural Studio Softbox Environment (zero external HDR fetch) */}
      <Environment resolution={isSoftwareGl ? 64 : 256} frames={1}>
        {/* Overhead elongated warm ivory softbox for liquid chrome ribbons */}
        <Lightformer
          form="rect"
          intensity={2.9}
          color="#F1F0E8"
          scale={[10, 2.2, 1]}
          position={[0, 5.2, 1.5]}
          rotation={[Math.PI / 2.3, 0, 0.2]}
        />
        {/* Left cool silver architectural reflection strip */}
        <Lightformer
          form="rect"
          intensity={1.9}
          color="#D8DED5"
          scale={[2.4, 8, 1]}
          position={[-5.5, 1.2, 2.2]}
          rotation={[0, Math.PI / 2.6, 0]}
        />
        {/* Right subtle dark-ivory specular edge */}
        <Lightformer
          form="rect"
          intensity={1.25}
          color="#B8BDB5"
          scale={[2.0, 6.5, 1]}
          position={[5.5, 0.5, -1.2]}
          rotation={[0, -Math.PI / 2.4, 0]}
        />
        {/* Controlled lime-green studio edge strip behind sculpture */}
        <Lightformer
          form="rect"
          intensity={1.55}
          color={accentHex}
          scale={[6, 1.2, 1]}
          position={[-2.2, -1.8, -5.2]}
          rotation={[0.25, 0.35, 0]}
        />
        {/* Deep obsidian floor bounce preserving dark contrast */}
        <Lightformer
          form="ring"
          intensity={0.45}
          color="#1D221E"
          scale={[8, 8, 1]}
          position={[0, -4.5, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
      </Environment>

      {/* Calibrated 3-point studio lighting rig */}
      <hemisphereLight args={['#F1F0E8', '#101211', 0.42]} />

      <directionalLight
        position={[4.6, 5.8, 4.2]}
        intensity={1.75}
        color="#F1F0E8"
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

      <directionalLight position={[-4.5, 1.4, 3.0]} intensity={0.68} color="#929890" />

      <spotLight
        ref={rimLightRef}
        position={[-3.2, -1.5, -3.6]}
        intensity={5.2}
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
          geometry={geometries.chromeGeo}
          castShadow={!isSoftwareGl && !isLowPower}
          receiveShadow={!isSoftwareGl && !isLowPower}
        >
          <meshPhysicalMaterial
            color="#ECEDE8"
            metalness={0.98}
            roughness={0.08}
            anisotropy={0.85}
            anisotropyRotation={0.35}
            clearcoat={1.0}
            clearcoatRoughness={0.04}
            envMapIntensity={1.55}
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
                float ribbonWave = sin(position.x * 2.4 + position.y * 2.1 + uTime * 0.7) * cos(position.z * 2.2 - uTime * 0.55);
                transformed += normal * (ribbonWave * uAmp);
                `
              );
            }}
          />
        </mesh>

        {/* 2. Secondary Counter-Flowing Obsidian Titanium Ribbon */}
        <mesh
          ref={obsidianRibbonRef}
          geometry={geometries.obsidianGeo}
          castShadow={!isSoftwareGl && !isLowPower}
          receiveShadow={!isSoftwareGl && !isLowPower}
        >
          <meshPhysicalMaterial
            color="#242925"
            metalness={0.91}
            roughness={0.28}
            anisotropy={0.9}
            clearcoat={0.45}
            clearcoatRoughness={0.16}
            envMapIntensity={1.3}
          />
        </mesh>

        {/* 3. Tertiary Satin Silver Equilibrium Ribbon */}
        <mesh
          ref={silverRibbonRef}
          geometry={geometries.silverGeo}
          castShadow={!isSoftwareGl && !isLowPower}
          receiveShadow={!isSoftwareGl && !isLowPower}
        >
          <meshPhysicalMaterial
            color="#A4AAA0"
            metalness={0.94}
            roughness={0.18}
            anisotropy={0.78}
            clearcoat={0.75}
            clearcoatRoughness={0.1}
            envMapIntensity={1.35}
          />
        </mesh>

        {/* 4. Controlled Lime Equilibrium Flow Filament */}
        <mesh ref={filamentRef} geometry={geometries.filamentGeo}>
          <meshStandardMaterial
            ref={filamentMatRef}
            color="#B7E36B"
            metalness={0.78}
            roughness={0.22}
            emissive="#B7E36B"
            emissiveIntensity={0.16}
            envMapIntensity={1.2}
          />
        </mesh>

        {/* 5. Open Architectural Meridian Cradle */}
        <mesh ref={cradleRef} geometry={geometries.cradleGeo}>
          <meshPhysicalMaterial
            color="#4C534D"
            metalness={0.9}
            roughness={0.26}
            anisotropy={0.8}
            envMapIntensity={1.2}
          />
        </mesh>
      </group>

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
        geometries.groundingTex && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.78, 0]}>
            <planeGeometry args={[3.8, 3.8]} />
            <meshBasicMaterial
              map={geometries.groundingTex}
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

export function SculptureSvgFallback({ isOverBudget }: { isOverBudget: boolean }) {
  const accent = isOverBudget ? '#E07A5F' : '#B7E36B';
  return (
    <div className="w-full h-[270px] sm:h-[310px] flex items-center justify-center">
      <svg
        width="210"
        height="190"
        viewBox="0 0 210 190"
        fill="none"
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
  balanceRatio,
  isOverBudget,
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

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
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

  if (contextLost || !runtimeTier.webglSupported) {
    return <SculptureSvgFallback isOverBudget={isOverBudget} />;
  }

  const isActive = isVisible && isTabActive;

  return (
    <div
      ref={wrapperRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative w-full h-[270px] sm:h-[310px] select-none cursor-grab active:cursor-grabbing"
      aria-label="Interactive 3D FINORA Kinetic Chrome Ribbon Sculpture"
    >
      <Canvas
        dpr={runtimeTier.isSoftwareGl ? 1 : runtimeTier.isLowPower ? [1, 1.25] : [1, 1.75]}
        shadows={!runtimeTier.isSoftwareGl && !runtimeTier.isLowPower}
        frameloop={isActive && !prefersReduced ? 'always' : 'demand'}
        camera={{ position: [0, 0.28, 5.4], fov: 35, near: 0.1, far: 50 }}
        gl={{
          antialias: !runtimeTier.isSoftwareGl,
          alpha: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
        onCreated={({ gl, scene }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          scene.fog = new THREE.FogExp2(0x101211, 0.025);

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
