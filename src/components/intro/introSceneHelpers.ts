import * as THREE from 'three';

export interface LogoTextures {
  wordmarkTex: THREE.CanvasTexture;
}

export function createLogoTextures(maxAnisotropy = 4): LogoTextures {
  // Custom Geometric FINORA Wordmark Texture (1024x204, aligned with finora-logo-full.svg)
  const wordmarkCanvas = document.createElement('canvas');
  wordmarkCanvas.width = 1024;
  wordmarkCanvas.height = 204;
  const wCtx = wordmarkCanvas.getContext('2d');
  if (!wCtx) {
    throw new Error('Unable to acquire 2D canvas context for wordmark texture.');
  }
  wCtx.save();

  const wmScale = 5.4;
  // Center glyph bounds (x: 78..244.5 => center 161.25, y: 23.6..48.4 => center 36)
  wCtx.translate(512 - 161.25 * wmScale, 102 - 36.0 * wmScale);
  wCtx.scale(wmScale, wmScale);

  const wmGrad = wCtx.createLinearGradient(78, 24, 245, 48);
  wmGrad.addColorStop(0, '#F7F6F0');
  wmGrad.addColorStop(0.62, '#E5E4DC');
  wmGrad.addColorStop(1, '#C8CCC3');
  wCtx.fillStyle = wmGrad;

  const glyphs: Array<{ d: string; evenodd?: boolean }> = [
    { d: 'M78 24H97.5V27.6H82.2V34.1H95V37.7H82.2V48H78V24Z' },
    { d: 'M107 24H111.2V48H107V24Z' },
    { d: 'M122 24H126.3L139.3 41.2V24H143.5V48H139.4L126.2 30.6V48H122V24Z' },
    {
      d: 'M166.1 23.6C173.4 23.6 178.7 28.9 178.7 36C178.7 43.1 173.4 48.4 166.1 48.4C158.8 48.4 153.5 43.1 153.5 36C153.5 28.9 158.8 23.6 166.1 23.6ZM166.1 27.5C161.2 27.5 157.7 31.1 157.7 36C157.7 40.9 161.2 44.5 166.1 44.5C171.0 44.5 174.5 40.9 174.5 36C174.5 31.1 171.0 27.5 166.1 27.5Z',
      evenodd: true,
    },
    {
      d: 'M188.5 24H200.1C205.2 24 208.6 26.9 208.6 31.5C208.6 35.2 206.3 37.9 202.4 38.7L209.3 48H204.3L197.9 39H192.7V48H188.5V24ZM192.7 27.6V35.4H199.6C202.6 35.4 204.4 33.9 204.4 31.5C204.4 29.1 202.6 27.6 199.6 27.6H192.7Z',
      evenodd: true,
    },
    {
      d: 'M229.3 24H233.7L244.5 48H239.9L237.3 41.8H225.7L223.1 48H218.5L229.3 24ZM227.2 38.2H235.8L231.5 28.4L227.2 38.2Z',
      evenodd: true,
    },
  ];

  for (const g of glyphs) {
    const p = new Path2D(g.d);
    if (g.evenodd) {
      wCtx.fill(p, 'evenodd');
    } else {
      wCtx.fill(p);
    }
  }
  wCtx.restore();

  const wordmarkTex = new THREE.CanvasTexture(wordmarkCanvas);
  wordmarkTex.colorSpace = THREE.SRGBColorSpace;
  wordmarkTex.minFilter = THREE.LinearMipmapLinearFilter;
  wordmarkTex.magFilter = THREE.LinearFilter;
  wordmarkTex.anisotropy = maxAnisotropy;
  wordmarkTex.generateMipmaps = true;
  wordmarkTex.needsUpdate = true;

  return { wordmarkTex };
}

export interface IntroRibbonOptions {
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
  taperEnds?: boolean;
}

/**
 * Generates seamless variable-width twisted liquid chrome ribbon geometry
 * using parallel-transport (Bishop) frames to prevent twisting/pinching artifacts.
 */
export function createIntroRibbonGeometry(opts: IntroRibbonOptions): THREE.BufferGeometry {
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
    taperEnds = true,
  } = opts;

  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal', 0.5);
  const ringCount = tubularSegments + 1;
  const vertPerRing = radialSegments + 1;

  const centers: THREE.Vector3[] = [];
  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i < ringCount; i++) {
    const u = i / tubularSegments;
    centers.push(curve.getPointAt(u));
    tangents.push(curve.getTangentAt(u).normalize());
  }

  const normals: THREE.Vector3[] = [];
  const binormals: THREE.Vector3[] = [];

  const t0 = tangents[0];
  const refUp = Math.abs(t0.y) < 0.88 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const n0 = new THREE.Vector3().crossVectors(refUp, t0).normalize();
  const b0 = new THREE.Vector3().crossVectors(t0, n0).normalize();
  normals.push(n0);
  binormals.push(b0);

  const q = new THREE.Quaternion();
  for (let i = 1; i < ringCount; i++) {
    q.setFromUnitVectors(tangents[i - 1], tangents[i]);
    const n = normals[i - 1].clone().applyQuaternion(q).normalize();
    const b = new THREE.Vector3().crossVectors(tangents[i], n).normalize();
    normals.push(n);
    binormals.push(b);
  }

  if (closed) {
    const lastN = normals[ringCount - 1];
    const startN = normals[0];
    const cosA = THREE.MathUtils.clamp(lastN.dot(startN), -1, 1);
    const sinA = new THREE.Vector3().crossVectors(lastN, startN).dot(tangents[0]);
    const angleDiff = Math.atan2(sinA, cosA);

    for (let i = 0; i < ringCount; i++) {
      const u = i / tubularSegments;
      const corr = angleDiff * u;
      const c = Math.cos(corr);
      const s = Math.sin(corr);
      const corrN = normals[i].clone().multiplyScalar(c).addScaledVector(binormals[i], s).normalize();
      const corrB = new THREE.Vector3().crossVectors(tangents[i], corrN).normalize();
      normals[i] = corrN;
      binormals[i] = corrB;
    }
  }

  const positions = new Float32Array(ringCount * vertPerRing * 3);
  const uvs = new Float32Array(ringCount * vertPerRing * 2);
  const indices: number[] = [];

  const localPos = new THREE.Vector3();
  const worldPos = new THREE.Vector3();

  for (let i = 0; i < ringCount; i++) {
    const u = i / tubularSegments;
    const center = centers[i];
    const n = normals[i];
    const b = binormals[i];

    const endTaper = closed || !taperEnds ? 1.0 : Math.sin(u * Math.PI) * 0.72 + 0.28;
    const mod = 1 + widthVariation * Math.sin(u * Math.PI * 2 * lobeFreq);
    const w = width * mod * endTaper;
    const th = thickness * (0.85 + 0.15 * mod) * endTaper;

    const twist = u * Math.PI * 2 * twistTurns + twistOffset;
    const ct = Math.cos(twist);
    const st = Math.sin(twist);

    for (let j = 0; j < vertPerRing; j++) {
      const v = j / radialSegments;
      const theta = v * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const lx = w * cosT;
      const ly = th * sinT * (1.0 - 0.24 * cosT * cosT);

      const rx = lx * ct - ly * st;
      const ry = lx * st + ly * ct;

      localPos.copy(n).multiplyScalar(rx).addScaledVector(b, ry);
      worldPos.copy(center).add(localPos);

      const idx = i * vertPerRing + j;
      positions[idx * 3] = worldPos.x;
      positions[idx * 3 + 1] = worldPos.y;
      positions[idx * 3 + 2] = worldPos.z;
      uvs[idx * 2] = u * 4;
      uvs[idx * 2 + 1] = v;
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * vertPerRing + j;
      const b = (i + 1) * vertPerRing + j;
      const c = (i + 1) * vertPerRing + (j + 1);
      const d = i * vertPerRing + (j + 1);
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

export interface Finora3DMonogramUpdateState {
  spineForm: number;
  crestForm: number;
  wingForm: number;
  ridgeReveal: number;
  silverSweep: number;
  limeSweep: number;
  pulse: number;
  dissolve: number;
  time: number;
}

export interface Finora3DMonogramBundle {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  update: (state: Finora3DMonogramUpdateState) => void;
}

function svgTo3D(x: number, y: number, z = 0): THREE.Vector3 {
  const s = 0.036;
  return new THREE.Vector3((x - 33) * s, (32 - y) * s, z);
}

/**
 * Builds the sculptural 3D FINORA monogram out of 4 interlocking metallic forms:
 * 1. Counter-folded dark titanium vertical spine (#252B28)
 * 2. Primary sculpted metallic silver horizon crest (#D7DAD5)
 * 3. Interlocking kinetic growth wing (#E2E4DE)
 * 4. Restrained luminous #B7E36B precision ridge
 */
export function createFinora3DMonogram(isSoftwareGl = false): Finora3DMonogramBundle {
  const group = new THREE.Group();

  const segT = isSoftwareGl ? 64 : 128;
  const segR = isSoftwareGl ? 10 : 16;

  // 1. Counter-folded dark titanium spine (15..22, y: 53.5 -> 30.8)
  const spinePts = [
    svgTo3D(18.5, 53.8, -0.09),
    svgTo3D(18.7, 47.6, -0.04),
    svgTo3D(18.8, 40.4, 0.01),
    svgTo3D(18.9, 31.2, 0.02),
  ];
  const spineGeo = createIntroRibbonGeometry({
    points: spinePts,
    closed: false,
    tubularSegments: segT,
    radialSegments: segR,
    width: 0.132,
    thickness: 0.056,
    widthVariation: 0.08,
    lobeFreq: 1,
    twistTurns: 0.08,
    twistOffset: 0.15,
    taperEnds: false,
  });
  const spineMat = new THREE.MeshPhysicalMaterial({
    color: '#252B28',
    metalness: 0.94,
    roughness: 0.24,
    anisotropy: 0.72,
    clearcoat: 0.65,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.55,
    transparent: true,
    opacity: 0,
  });
  const spineMesh = new THREE.Mesh(spineGeo, spineMat);
  spineMesh.renderOrder = 4;
  group.add(spineMesh);

  // 2. Primary sculpted silver horizon crest (sweeping up and arching rightward)
  const crestPts = [
    svgTo3D(18.6, 43.2, -0.05),
    svgTo3D(18.6, 30.8, 0.02),
    svgTo3D(19.6, 20.6, 0.08),
    svgTo3D(25.2, 14.6, 0.11),
    svgTo3D(34.5, 13.4, 0.08),
    svgTo3D(43.8, 13.7, 0.03),
    svgTo3D(51.4, 14.2, -0.03),
  ];
  const crestGeo = createIntroRibbonGeometry({
    points: crestPts,
    closed: false,
    tubularSegments: segT,
    radialSegments: segR,
    width: 0.145,
    thickness: 0.054,
    widthVariation: 0.14,
    lobeFreq: 1.5,
    twistTurns: -0.14,
    twistOffset: 0.1,
    taperEnds: false,
  });
  const crestMat = new THREE.MeshPhysicalMaterial({
    color: '#E2E4DE',
    metalness: 0.98,
    roughness: 0.09,
    anisotropy: 0.84,
    anisotropyRotation: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    emissive: '#D7DAD5',
    emissiveIntensity: 0,
    envMapIntensity: 1.85,
    transparent: true,
    opacity: 0,
  });
  const crestMesh = new THREE.Mesh(crestGeo, crestMat);
  crestMesh.renderOrder = 5;
  group.add(crestMesh);

  // 3. Interlocking kinetic growth wing
  const wingPts = [
    svgTo3D(22.4, 38.2, 0.05),
    svgTo3D(29.8, 37.3, 0.12),
    svgTo3D(37.4, 34.4, 0.14),
    svgTo3D(43.4, 29.8, 0.11),
    svgTo3D(48.0, 24.0, 0.06),
  ];
  const wingGeo = createIntroRibbonGeometry({
    points: wingPts,
    closed: false,
    tubularSegments: segT,
    radialSegments: segR,
    width: 0.116,
    thickness: 0.042,
    widthVariation: 0.18,
    lobeFreq: 1.2,
    twistTurns: 0.16,
    twistOffset: 0.2,
    taperEnds: false,
  });
  const wingMat = new THREE.MeshPhysicalMaterial({
    color: '#D7DAD5',
    metalness: 0.97,
    roughness: 0.11,
    anisotropy: 0.82,
    clearcoat: 0.95,
    clearcoatRoughness: 0.06,
    emissive: '#F1F0E8',
    emissiveIntensity: 0,
    envMapIntensity: 1.75,
    transparent: true,
    opacity: 0,
  });
  const wingMesh = new THREE.Mesh(wingGeo, wingMat);
  wingMesh.renderOrder = 6;
  group.add(wingMesh);

  // 4. Restrained #B7E36B precision ridge nested along the kinetic wing
  const ridgePts = [
    svgTo3D(23.8, 36.2, 0.10),
    svgTo3D(30.6, 35.4, 0.17),
    svgTo3D(38.0, 32.5, 0.19),
    svgTo3D(43.8, 28.0, 0.155),
    svgTo3D(48.2, 23.2, 0.105),
  ];
  const ridgeGeo = createIntroRibbonGeometry({
    points: ridgePts,
    closed: false,
    tubularSegments: segT,
    radialSegments: 10,
    width: 0.025,
    thickness: 0.016,
    widthVariation: 0.12,
    lobeFreq: 1,
    twistTurns: 0,
    twistOffset: 0,
    taperEnds: true,
  });
  const ridgeMat = new THREE.MeshStandardMaterial({
    color: '#B7E36B',
    metalness: 0.65,
    roughness: 0.18,
    emissive: '#B7E36B',
    emissiveIntensity: 0.35,
    envMapIntensity: 1.35,
    transparent: true,
    opacity: 0,
  });
  const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
  ridgeMesh.renderOrder = 7;
  group.add(ridgeMesh);

  const spineIdxPerRing = segR * 6;
  const ridgeIdxPerRing = 10 * 6;

  const update = (s: Finora3DMonogramUpdateState) => {
    const masterFade = 1 - THREE.MathUtils.smoothstep(s.dissolve, 0.16, 0.92);

    // Progressive curve-following assembly via clean ring-aligned drawRange
    const spineRings = Math.max(2, Math.floor(THREE.MathUtils.clamp(s.spineForm, 0, 1) * segT));
    const crestRings = Math.max(2, Math.floor(THREE.MathUtils.clamp(s.crestForm, 0, 1) * segT));
    const wingRings = Math.max(2, Math.floor(THREE.MathUtils.clamp(s.wingForm, 0, 1) * segT));
    const ridgeRings = Math.max(2, Math.floor(THREE.MathUtils.clamp(s.ridgeReveal, 0, 1) * segT));

    spineGeo.setDrawRange(0, spineRings * spineIdxPerRing);
    crestGeo.setDrawRange(0, crestRings * spineIdxPerRing);
    wingGeo.setDrawRange(0, wingRings * spineIdxPerRing);
    ridgeGeo.setDrawRange(0, ridgeRings * ridgeIdxPerRing);

    spineMat.opacity = THREE.MathUtils.smoothstep(s.spineForm, 0.02, 0.25) * masterFade;
    crestMat.opacity = THREE.MathUtils.smoothstep(s.crestForm, 0.02, 0.22) * masterFade;
    wingMat.opacity = THREE.MathUtils.smoothstep(s.wingForm, 0.02, 0.24) * masterFade;
    ridgeMat.opacity = THREE.MathUtils.smoothstep(s.ridgeReveal, 0.04, 0.35) * masterFade;

    // Silver sweep catchlight + restrained #B7E36B reflection pulse
    const silverGlow = Math.exp(-Math.pow((s.silverSweep - 0.35) * 2.1, 2)) * 0.22;
    const limeCatch = Math.exp(-Math.pow((s.limeSweep - 0.42) * 2.5, 2));
    const pulseWave = Math.sin(s.pulse * Math.PI);

    crestMat.emissiveIntensity = silverGlow * 0.7 + pulseWave * 0.12;
    wingMat.emissiveIntensity = silverGlow * 0.85 + limeCatch * 0.14;
    ridgeMat.emissiveIntensity = 0.28 + limeCatch * 1.15 + pulseWave * 0.45;

    // Gentle sculptural depth settling + luxury poise
    const settle = 1 - THREE.MathUtils.smoothstep(s.crestForm, 0.1, 1.0);
    group.rotation.y = Math.sin(s.time * 0.9) * 0.032 - settle * 0.32;
    group.rotation.x = Math.cos(s.time * 0.75) * 0.022 + settle * 0.14;

    const wingSettle = 1 - THREE.MathUtils.smoothstep(s.wingForm, 0.0, 1.0);
    wingMesh.position.z = wingSettle * 0.16;
    ridgeMesh.position.z = wingSettle * 0.16;
  };

  return {
    group,
    geometries: [spineGeo, crestGeo, wingGeo, ridgeGeo],
    materials: [spineMat, crestMat, wingMat, ridgeMat],
    update,
  };
}

export function createWordmarkShaderMaterial(textures: LogoTextures): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uWordmarkReveal: { value: 0 },
      uMetallicSweep: { value: -0.8 },
      uLimeSweep: { value: -0.5 },
      uPulse: { value: 0 },
      uDissolve: { value: 0 },
      uWordmarkTex: { value: textures.wordmarkTex },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;

      uniform float uWordmarkReveal;
      uniform float uMetallicSweep;
      uniform float uLimeSweep;
      uniform float uPulse;
      uniform float uDissolve;
      uniform sampler2D uWordmarkTex;

      void main() {
        vec2 sampleUv = vec2(
          (vUv.x - 0.5) * mix(1.06, 1.0, uWordmarkReveal) + 0.5,
          vUv.y
        );
        float inBounds =
          step(0.0, sampleUv.x) * step(sampleUv.x, 1.0) *
          step(0.0, sampleUv.y) * step(sampleUv.y, 1.0);

        vec4 wmSample = texture2D(uWordmarkTex, clamp(sampleUv, 0.0, 1.0)) * inBounds;

        vec3 silver = vec3(0.955, 0.950, 0.920);
        vec3 titanium = vec3(0.573, 0.596, 0.565);
        vec3 lime = vec3(0.718, 0.890, 0.420);

        // Clean silver light sweep across FINORA letterforms
        float sweepX = (vUv.x - 0.5) * 1.15;
        float silverBand = exp(-pow((sweepX - uMetallicSweep) * 4.8, 2.0));
        float limeGlint = exp(-pow((sweepX - (uLimeSweep - 0.42)) * 5.2, 2.0));
        float pulseBoost = sin(uPulse * 3.14159) * 0.22;

        vec3 letterColor = wmSample.rgb
          + silver * ((silverBand * 0.44 + pulseBoost * 0.24) * wmSample.a)
          + lime * (limeGlint * 0.14 * wmSample.a);

        // Restrained hairline rule below the wordmark
        float lineY = abs(vUv.y - 0.08);
        float halfW = 0.24 * uWordmarkReveal;
        float hairline =
          smoothstep(halfW, halfW * 0.2, abs(vUv.x - 0.5)) *
          exp(-lineY * 145.0) *
          uWordmarkReveal;

        float masterFade = 1.0 - smoothstep(0.16, 0.90, uDissolve);
        float letterAlpha = wmSample.a * uWordmarkReveal;
        float lineAlpha = hairline * 0.72;
        float outAlpha = clamp(max(letterAlpha, lineAlpha), 0.0, 1.0) * masterFade;

        vec3 outColor = mix(mix(titanium, lime, 0.78), letterColor, clamp(letterAlpha * 1.15, 0.0, 1.0));
        gl_FragColor = vec4(outColor, outAlpha);
      }
    `,
  });
}

export function createBackdropShaderMaterial(width: number, height: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uAmbient: { value: 0 },
      uRays: { value: 0 },
      uLens: { value: 0 },
      uPulse: { value: 0 },
      uExpand: { value: 0 },
      uDissolve: { value: 0 },
      uCamOffset: { value: new THREE.Vector2(0, 0) },
      uResolution: { value: new THREE.Vector2(width, height) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.9999, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;

      uniform float uTime;
      uniform float uAmbient;
      uniform float uRays;
      uniform float uLens;
      uniform float uPulse;
      uniform float uExpand;
      uniform float uDissolve;
      uniform vec2 uCamOffset;
      uniform vec2 uResolution;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
        vec2 p = (vUv - 0.5) * aspect;
        float responsiveScale = clamp(aspect.x / 0.72, 0.56, 1.0);
        vec2 sp = p / responsiveScale;

        // Parallax-coupled gravitational center
        vec2 center = vec2(-uCamOffset.x * 0.14, 0.03 - uCamOffset.y * 0.14);
        vec2 lp = sp - center;
        float r = length(lp);
        float angle = atan(lp.y, lp.x);

        // Deep obsidian black #050605 transitioning seamlessly into #101211
        vec3 deepBlack = vec3(0.0196, 0.0235, 0.0196);
        vec3 targetBg = vec3(0.0627, 0.0706, 0.0667);
        vec3 baseColor = mix(deepBlack, targetBg, uDissolve);

        vec3 silver = vec3(0.945, 0.941, 0.910);
        vec3 titanium = vec3(0.573, 0.596, 0.565);
        vec3 lime = vec3(0.718, 0.890, 0.420);
        vec3 brightLime = vec3(0.867, 0.965, 0.678);

        // Soft atmospheric horizon illumination
        float ambientRadial = exp(-r * r * 4.4) * uAmbient;
        float atmosphericHaze = exp(-r * 2.2) * (0.12 * uAmbient + 0.08 * uRays);

        // Volumetric crepuscular light rays radiating behind the lens core
        float raySpin = angle + uTime * 0.07;
        float rayPattern1 = pow(max(0.0, sin(raySpin * 5.0 + noise(vec2(angle * 2.0, uTime * 0.18)) * 1.4)), 3.0);
        float rayPattern2 = pow(max(0.0, cos(raySpin * 8.0 - 0.8 + noise(vec2(angle * 3.0, -uTime * 0.12)) * 1.1)), 4.0);
        float rayMask = smoothstep(0.05, 0.24, r) * exp(-r * 1.55);
        float volumetricRays = (rayPattern1 * 0.62 + rayPattern2 * 0.38) * rayMask * uRays;

        // Gravitational lens light bending & Einstein rings
        float baseRadius = mix(0.13, 0.255, uLens) + uExpand * 0.72;
        float warpStrength = 0.036 * uLens * (1.0 - uExpand * 0.85);
        vec2 lensedP = lp - normalize(lp + 1e-4) * (warpStrength / (r + 0.12));
        float lensedR = length(lensedP);

        float ringDist = abs(r - baseRadius);
        float angularMod = 0.75 + 0.25 * sin(angle * 2.0 - uTime * 0.85);
        float primaryRing = exp(-ringDist * 40.0) * angularMod * uLens;

        float arcDist = abs(r - (baseRadius + 0.042));
        float arcMask = smoothstep(-0.35, 0.85, cos(angle * 2.0 + uTime * 0.5));
        float limeArc = exp(-arcDist * 52.0) * arcMask * uLens;

        float innerCaustic = exp(-abs(lensedR - 0.17) * 22.0) * 0.28 * uLens;
        float coreHorizon = smoothstep(0.07, 0.21, r);

        // Synchronized delicate light pulse wave
        float pulseRadius = 0.08 + uPulse * 0.58;
        float pulseWave = exp(-abs(r - pulseRadius) * 28.0) * sin(uPulse * 3.14159) * 0.65;

        // Expansive handoff light wave
        float handoffWave = exp(-abs(r - (0.22 + uExpand * 0.96)) * 15.0) * uExpand * (1.0 - uDissolve);

        float fieldFade = 1.0 - smoothstep(0.28, 1.0, uDissolve);

        vec3 light = vec3(0.0);
        light += mix(titanium, lime, 0.36) * ((ambientRadial * 0.15 + atmosphericHaze * 0.25));
        light += mix(silver, lime, 0.28) * (volumetricRays * 0.19);
        light += silver * (primaryRing * 0.42 * coreHorizon);
        light += lime * ((limeArc * 0.4 + innerCaustic * 0.26) * coreHorizon);
        light += mix(brightLime, silver, 0.35) * (pulseWave * 0.42);
        light += mix(silver, lime, 0.48) * (handoffWave * 0.36);

        // Subtle cinematic vignette preserving dark luxury edges
        float vignette = smoothstep(1.35, 0.25, length(p));
        vec3 color = baseColor + light * fieldFade * mix(0.6, 1.0, vignette);

        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}

export interface ParticleFieldBundle {
  points: THREE.Points;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
}

export function createMetallicParticleField(
  count: number,
  pixelRatio: number
): ParticleFieldBundle {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);
  const tints = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    // Distribute around a broad 3D volume with realistic near/mid/far focal depth
    const angle = Math.random() * Math.PI * 2;
    const radius = 0.95 + Math.pow(Math.random(), 0.72) * 3.8;
    const x = Math.cos(angle) * radius * 1.25;
    const y = Math.sin(angle) * radius * 0.85;
    const z = (Math.random() - 0.42) * 5.8;

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    phases[i] = Math.random() * Math.PI * 2;
    sizes[i] = 10 + Math.random() * 22;
    tints[i] = Math.random();
  }

  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aTint', new THREE.BufferAttribute(tints, 1));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uOpacity: { value: 0 },
      uPulse: { value: 0 },
      uFocusZ: { value: 0.35 },
    },
    vertexShader: `
      attribute float aPhase;
      attribute float aSize;
      attribute float aTint;

      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uFocusZ;

      varying float vBlur;
      varying float vTint;
      varying float vTwinkle;

      void main() {
        vec3 pos = position;

        float orbit = uTime * (0.045 + 0.025 * sin(aPhase));
        float cs = cos(orbit);
        float sn = sin(orbit);
        vec2 rotated = vec2(pos.x * cs - pos.y * sn, pos.x * sn + pos.y * cs);
        pos.x = rotated.x + sin(uTime * 0.45 + aPhase) * 0.14;
        pos.y = rotated.y + cos(uTime * 0.38 + aPhase * 1.3) * 0.12;
        pos.z += sin(uTime * 0.32 + aPhase) * 0.18;

        float dofDist = clamp(abs(pos.z - uFocusZ) / 2.6, 0.0, 1.0);
        vBlur = dofDist;
        vTint = aTint;
        vTwinkle = 0.55 + 0.45 * sin(uTime * 1.6 + aPhase * 3.0);

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float perspectiveScale = 5.5 / max(-mvPosition.z, 1.2);
        gl_PointSize = aSize * (1.0 + dofDist * 1.45) * perspectiveScale * uPixelRatio;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform float uOpacity;
      uniform float uPulse;

      varying float vBlur;
      varying float vTint;
      varying float vTwinkle;

      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float dist = length(c);
        if (dist > 0.5) discard;

        float edgeSoftness = mix(0.18, 0.46, vBlur);
        float disc = smoothstep(0.5, 0.5 - edgeSoftness, dist);
        float core = exp(-dist * dist * mix(38.0, 10.0, vBlur));

        vec3 silver = vec3(0.945, 0.941, 0.910);
        vec3 titanium = vec3(0.58, 0.61, 0.57);
        vec3 lime = vec3(0.718, 0.890, 0.420);

        vec3 baseCol = vTint > 0.76 ? lime : mix(titanium, silver, vTwinkle);
        float pulseLift = 1.0 + sin(uPulse * 3.14159) * 0.55;
        float alpha = (disc * 0.42 + core * 0.68) * mix(0.85, 0.36, vBlur) * vTwinkle * uOpacity * pulseLift;

        gl_FragColor = vec4(baseCol, clamp(alpha, 0.0, 0.95));
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { points, geometry, material };
}
