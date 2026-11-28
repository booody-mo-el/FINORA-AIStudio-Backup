import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

interface FinancialOrb3DProps {
  balanceRatio: number;
  isOverBudget: boolean;
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createSubtleGroundingTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(183, 227, 107, 0.15)');
    grad.addColorStop(0.5, 'rgba(241, 240, 232, 0.04)');
    grad.addColorStop(1, 'rgba(16, 18, 17, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const _dummy = new THREE.Object3D();

export function FinancialOrb3D({ balanceRatio, isOverBudget }: FinancialOrb3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const healthRef = useRef({ balanceRatio, isOverBudget });
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    healthRef.current = { balanceRatio, isOverBudget };
  }, [balanceRatio, isOverBudget]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isSoftwareGl = detectSoftwareGl();

    const width = Math.max(container.clientWidth, 260);
    const height = Math.max(container.clientHeight, 260);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x101211, 0.032);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0, 0.22, 6.2);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = false;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.appendChild(renderer.domElement);

    // Studio environment reflections for liquid-metal highlights
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Three-point studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0xf1f0e8, 0x101211, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xf1f0e8, 2.0);
    keyLight.position.set(4.5, 5.5, 4.2);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x929890, 0.85);
    fillLight.position.set(-4.5, 1.2, 3.0);
    scene.add(fillLight);

    const rimLight = new THREE.PointLight(0xb7e36b, 2.6, 16, 2);
    rimLight.position.set(-3.4, -1.4, -3.5);
    scene.add(rimLight);

    const sculptureGroup = new THREE.Group();
    scene.add(sculptureGroup);

    const disposables: Array<{ dispose: () => void }> = [envTarget];

    // 1. Liquid-Metal Core Sculpture (PBR MeshPhysicalMaterial + GLSL fluid deformation)
    const liquidDetail = isSoftwareGl ? 3 : 5;
    const liquidGeo = new THREE.IcosahedronGeometry(0.84, liquidDetail);
    const liquidUniforms = {
      uTime: { value: 0 },
      uAmp: { value: prefersReduced ? 0.0 : 0.085 },
    };

    const liquidMat = new THREE.MeshPhysicalMaterial({
      color: 0xb9bdb5,
      metalness: 0.96,
      roughness: 0.14,
      anisotropy: 0.85,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      emissive: 0x171a18,
      emissiveIntensity: 0.25,
    });

    liquidMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = liquidUniforms.uTime;
      shader.uniforms.uAmp = liquidUniforms.uAmp;

      const deformFn = `
        uniform float uTime;
        uniform float uAmp;
        vec3 finoraDeform(vec3 p) {
          float n1 = sin(p.x * 3.1 + uTime * 0.95) * cos(p.y * 2.9 - uTime * 0.8);
          float n2 = sin(p.z * 3.5 + uTime * 0.75) * cos(p.x * 2.4 + uTime * 0.65);
          float disp = (n1 * 0.6 + n2 * 0.4) * uAmp;
          return p + normalize(p) * disp;
        }
      `;

      shader.vertexShader = deformFn + '\n' + shader.vertexShader;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        `
        #include <beginnormal_vertex>
        float eps = 0.02;
        vec3 p0 = finoraDeform(position);
        vec3 px = finoraDeform(position + vec3(eps, 0.0, 0.0));
        vec3 py = finoraDeform(position + vec3(0.0, eps, 0.0));
        vec3 pz = finoraDeform(position + vec3(0.0, 0.0, eps));
        vec3 approxGrad = normalize(cross(px - p0, py - p0) + cross(py - p0, pz - p0) + normalize(position) * 0.35);
        objectNormal = normalize(mix(objectNormal, approxGrad, 0.38));
        `
      );

      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        transformed = finoraDeform(position);
        `
      );
    };

    const liquidMesh = new THREE.Mesh(liquidGeo, liquidMat);
    sculptureGroup.add(liquidMesh);
    disposables.push(liquidGeo, liquidMat);

    // 2. Smoked Translucent Faceted Prism Enclosure
    const crystalGeo = new THREE.OctahedronGeometry(1.24, 0);
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0x222623,
      metalness: 0.04,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      ior: 1.54,
      thickness: 1.1,
      transmission: isSoftwareGl ? 0 : 0.72,
      transparent: true,
      opacity: isSoftwareGl ? 0.24 : 0.9,
      depthWrite: false,
    });
    const crystalMesh = new THREE.Mesh(crystalGeo, crystalMat);
    crystalMesh.renderOrder = 2;
    sculptureGroup.add(crystalMesh);
    disposables.push(crystalGeo, crystalMat);

    const crystalWireGeo = new THREE.EdgesGeometry(crystalGeo);
    const crystalWireMat = new THREE.LineBasicMaterial({
      color: 0xb7e36b,
      transparent: true,
      opacity: 0.35,
    });
    const crystalWire = new THREE.LineSegments(crystalWireGeo, crystalWireMat);
    crystalMesh.add(crystalWire);
    disposables.push(crystalWireGeo, crystalWireMat);

    // 3. Layered Brushed Titanium Gimbal Blades
    const outerBladeGeo = new THREE.TorusGeometry(1.58, 0.036, 4, 120);
    const outerBladeMat = new THREE.MeshPhysicalMaterial({
      color: 0x2c312d,
      metalness: 0.92,
      roughness: 0.24,
      anisotropy: 0.8,
    });
    const outerBlade = new THREE.Mesh(outerBladeGeo, outerBladeMat);
    outerBlade.rotation.set(Math.PI * 0.36, Math.PI * 0.14, 0);
    sculptureGroup.add(outerBlade);
    disposables.push(outerBladeGeo, outerBladeMat);

    const midBladeGeo = new THREE.TorusGeometry(1.82, 0.022, 4, 120);
    const midBladeMat = new THREE.MeshPhysicalMaterial({
      color: 0xa6a89e,
      metalness: 0.95,
      roughness: 0.16,
      anisotropy: 0.85,
    });
    const midBlade = new THREE.Mesh(midBladeGeo, midBladeMat);
    midBlade.rotation.set(-Math.PI * 0.28, Math.PI * 0.32, 0.15);
    sculptureGroup.add(midBlade);
    disposables.push(midBladeGeo, midBladeMat);

    // 4. Precision Acid-Green Caliper Ring
    const caliperGeo = new THREE.TorusGeometry(1.4, 0.011, 12, 120);
    const caliperMat = new THREE.MeshStandardMaterial({
      color: 0xb7e36b,
      metalness: 0.72,
      roughness: 0.22,
      emissive: 0xb7e36b,
      emissiveIntensity: 0.22,
    });
    const caliperRing = new THREE.Mesh(caliperGeo, caliperMat);
    caliperRing.rotation.set(Math.PI * 0.48, -Math.PI * 0.18, 0);
    sculptureGroup.add(caliperRing);
    disposables.push(caliperGeo, caliperMat);

    // 5. Calibrated Equatorial Index Ticks (InstancedMesh)
    const tickCount = 48;
    const tickGeo = new THREE.BoxGeometry(0.012, 0.052, 0.012);
    const tickMat = new THREE.MeshStandardMaterial({
      color: 0x929890,
      metalness: 0.85,
      roughness: 0.25,
    });
    const tickCollar = new THREE.InstancedMesh(tickGeo, tickMat, tickCount);
    const collarRadius = 1.98;
    for (let i = 0; i < tickCount; i++) {
      const angle = (i / tickCount) * Math.PI * 2;
      _dummy.position.set(Math.cos(angle) * collarRadius, 0, Math.sin(angle) * collarRadius);
      _dummy.rotation.set(0, -angle, Math.PI / 2);
      _dummy.scale.set(1, i % 4 === 0 ? 1.55 : 0.7, 1);
      _dummy.updateMatrix();
      tickCollar.setMatrixAt(i, _dummy.matrix);
    }
    tickCollar.instanceMatrix.needsUpdate = true;
    tickCollar.computeBoundingSphere();
    tickCollar.rotation.set(0.18, 0, -0.12);
    sculptureGroup.add(tickCollar);
    disposables.push(tickGeo, tickMat);

    // 6. Subtle Studio Grounding Disc
    const shadowTex = createSubtleGroundingTexture();
    const shadowGeo = new THREE.PlaneGeometry(3.8, 3.8);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -2.08;
    scene.add(shadowPlane);
    disposables.push(shadowTex, shadowGeo, shadowMat);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      pointerRef.current.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointerRef.current.y = THREE.MathUtils.clamp(ny, -1, 1);
    };

    const onPointerLeave = () => {
      pointerRef.current.x = 0;
      pointerRef.current.y = 0;
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };

    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 1);
        const h = Math.max(entry.contentRect.height, 1);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const targetAccentColor = new THREE.Color();

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      const { isOverBudget: overBudget } = healthRef.current;
      targetAccentColor.setHex(overBudget ? 0xe07a5f : 0xb7e36b);
      caliperMat.color.lerp(targetAccentColor, 1 - Math.exp(-3 * dt));
      caliperMat.emissive.lerp(targetAccentColor, 1 - Math.exp(-3 * dt));
      crystalWireMat.color.lerp(targetAccentColor, 1 - Math.exp(-3 * dt));
      rimLight.color.lerp(targetAccentColor, 1 - Math.exp(-3 * dt));

      if (!prefersReduced) {
        liquidUniforms.uTime.value = elapsed;
        sculptureGroup.position.y = Math.sin(elapsed * 0.72) * 0.05;
        liquidMesh.rotation.y += dt * 0.14;
        crystalMesh.rotation.y -= dt * 0.08;
        crystalMesh.rotation.x = Math.sin(elapsed * 0.3) * 0.08;
        outerBlade.rotation.z += dt * 0.1;
        midBlade.rotation.z -= dt * 0.085;
        caliperRing.rotation.z += dt * 0.13;
        tickCollar.rotation.y += dt * 0.045;
      }

      const targetRotY = pointerRef.current.x * 0.3;
      const targetRotX = -pointerRef.current.y * 0.2;
      sculptureGroup.rotation.y = THREE.MathUtils.damp(sculptureGroup.rotation.y, targetRotY, 4.0, dt);
      sculptureGroup.rotation.x = THREE.MathUtils.damp(sculptureGroup.rotation.x, targetRotX, 4.0, dt);

      renderer.render(scene, camera);

      if (prefersReduced) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      disposables.forEach((item) => item.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglUnavailable) {
    return (
      <div className="w-full h-[270px] sm:h-[310px] flex items-center justify-center">
        <svg
          width="160"
          height="160"
          viewBox="0 0 160 160"
          fill="none"
          aria-label="FINORA Geometric Emblem"
        >
          <circle cx="80" cy="80" r="62" stroke="#303631" strokeWidth="1.5" />
          <circle cx="80" cy="80" r="44" stroke={isOverBudget ? '#E07A5F' : '#B7E36B'} strokeWidth="1" strokeDasharray="4 4" />
          <polygon points="80,28 124,80 80,132 36,80" stroke="#F1F0E8" strokeOpacity="0.45" strokeWidth="1.2" fill="#101211" />
        </svg>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className="relative w-full h-[270px] sm:h-[310px] select-none cursor-grab active:cursor-grabbing"
      aria-label="Interactive 3D FINORA Liquid-Metal Financial Sculpture"
    />
  );
}
