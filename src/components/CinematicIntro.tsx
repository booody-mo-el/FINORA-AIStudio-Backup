import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FinoraBrandMark, FinoraWordmark } from './FinoraIcons';
import {
  createBackdropShaderMaterial,
  createFinora3DMonogram,
  createIntroRibbonGeometry,
  createLogoTextures,
  createMetallicParticleField,
  createWordmarkShaderMaterial,
  type Finora3DMonogramBundle,
  type LogoTextures,
  type ParticleFieldBundle,
} from './intro/introSceneHelpers';

interface CinematicIntroProps {
  onHandoffStart?: () => void;
  onComplete: () => void;
}

function probeIntroRuntime(): {
  prefersReduced: boolean;
  webglSupported: boolean;
  isSoftwareGl: boolean;
} {
  try {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      return { prefersReduced: true, webglSupported: false, isSoftwareGl: false };
    }
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) {
      return { prefersReduced: false, webglSupported: false, isSoftwareGl: true };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { prefersReduced: false, webglSupported: true, isSoftwareGl };
  } catch {
    return { prefersReduced: false, webglSupported: false, isSoftwareGl: true };
  }
}

const _lookTarget = new THREE.Vector3(0, 0, 0);
const _camTargetPos = new THREE.Vector3();

export function CinematicIntro({ onHandoffStart, onComplete }: CinematicIntroProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const skipBtnRef = useRef<HTMLButtonElement | null>(null);

  const fallbackWrapRef = useRef<HTMLDivElement | null>(null);
  const fallbackCrestRef = useRef<HTMLDivElement | null>(null);
  const fallbackWordmarkRef = useRef<HTMLDivElement | null>(null);
  const fallbackHairlineRef = useRef<HTMLDivElement | null>(null);
  const fallbackRingOuterRef = useRef<HTMLDivElement | null>(null);
  const fallbackRingInnerRef = useRef<HTMLDivElement | null>(null);

  const onHandoffRef = useRef(onHandoffStart);
  const onCompleteRef = useRef(onComplete);
  onHandoffRef.current = onHandoffStart;
  onCompleteRef.current = onComplete;

  const skipActionRef = useRef<(() => void) | null>(null);
  const [useFallback, setUseFallback] = useState(false);

  useEffect(() => {
    const runtime = probeIntroRuntime();
    const rootEl = rootRef.current;
    if (!rootEl) return;

    if (runtime.prefersReduced) {
      setUseFallback(true);
      const reducedTl = gsap.timeline({
        onComplete: () => onCompleteRef.current(),
      });
      reducedTl
        .set([fallbackWrapRef.current, fallbackCrestRef.current, fallbackWordmarkRef.current], {
          opacity: 1,
          scale: 1,
          y: 0,
          filter: 'blur(0px)',
        })
        .set(fallbackHairlineRef.current, { opacity: 1, scaleX: 1 })
        .to({}, { duration: 0.25 })
        .call(() => onHandoffRef.current?.())
        .to(rootEl, { opacity: 0, duration: 0.4, ease: 'power2.out' });

      return () => {
        reducedTl.kill();
      };
    }

    const container = mountRef.current;
    let webglActive = Boolean(container && runtime.webglSupported);
    if (!webglActive) {
      setUseFallback(true);
    }

    // Master choreographed state animated by GSAP across the 4 stages
    const introState = {
      ambient: 0,
      rays: 0,
      lens: 0,
      spineForm: 0,
      crestForm: 0,
      wingForm: 0,
      ridgeReveal: 0,
      silverSweep: -0.4,
      limeSweep: -0.5,
      metallicSweep: -0.8,
      wordmarkReveal: 0,
      pulse: 0,
      ribbonOpacity: 0,
      ribbonExpand: 0,
      particlesOpacity: 0,
      expand: 0,
      dissolve: 0,
      camX: -0.44,
      camY: -0.18,
      camZ: 4.95,
      camFov: 38,
    };

    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let camera: THREE.PerspectiveCamera | null = null;
    let envRenderTarget: THREE.WebGLRenderTarget | null = null;
    let logoTextures: LogoTextures | null = null;
    let monogramBundle: Finora3DMonogramBundle | null = null;

    let backdropGeo: THREE.PlaneGeometry | null = null;
    let backdropMat: THREE.ShaderMaterial | null = null;
    let wordmarkGeo: THREE.PlaneGeometry | null = null;
    let wordmarkMat: THREE.ShaderMaterial | null = null;
    let wordmarkMesh: THREE.Mesh | null = null;

    let chromeGeo: THREE.BufferGeometry | null = null;
    let obsidianGeo: THREE.BufferGeometry | null = null;
    let filamentGeo: THREE.BufferGeometry | null = null;
    let chromeMat: THREE.MeshPhysicalMaterial | null = null;
    let obsidianMat: THREE.MeshPhysicalMaterial | null = null;
    let filamentMat: THREE.MeshStandardMaterial | null = null;
    let particleBundle: ParticleFieldBundle | null = null;

    let rafId = 0;
    let syncTimerId = 0;
    let disposed = false;

    const updateResponsiveScale = () => {
      if (!camera || !monogramBundle || !wordmarkMesh) return;
      const dist = Math.max(camera.position.z - 0.35, 1.5);
      const visibleH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
      const visibleW = visibleH * camera.aspect;
      const responsive = THREE.MathUtils.clamp((visibleW * 0.72) / 1.95, 0.52, 1.08);
      const expandScale = 1 + introState.expand * 0.08;
      monogramBundle.group.scale.setScalar(responsive * expandScale);
      monogramBundle.group.position.set(0, 0.27 * responsive, 0.35);

      wordmarkMesh.scale.setScalar(responsive * expandScale);
      wordmarkMesh.position.set(
        0,
        (-0.42 - (1 - introState.wordmarkReveal) * 0.04) * responsive,
        0.38
      );
    };

    const handleResize = () => {
      if (!renderer || !container || !camera || !backdropMat) return;
      const w = Math.max(container.clientWidth, window.innerWidth);
      const h = Math.max(container.clientHeight, window.innerHeight);
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      backdropMat.uniforms.uResolution.value.set(w, h);
      updateResponsiveScale();
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setUseFallback(true);
    };

    let ribbonsGroup: THREE.Group | null = null;
    let chromeRibbonMesh: THREE.Mesh | null = null;
    let obsidianRibbonMesh: THREE.Mesh | null = null;
    let filamentRibbonMesh: THREE.Mesh | null = null;
    let rimLight: THREE.SpotLight | null = null;
    let specularSweepLight: THREE.PointLight | null = null;

    if (webglActive && container) {
      try {
        const isSw = runtime.isSoftwareGl;
        renderer = new THREE.WebGLRenderer({
          antialias: !isSw,
          alpha: false,
          powerPreference: 'high-performance',
        });

        const width = Math.max(container.clientWidth, window.innerWidth);
        const height = Math.max(container.clientHeight, window.innerHeight);
        const pixelRatio = isSw ? 1 : Math.min(window.devicePixelRatio, 2);

        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(width, height);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.12;
        renderer.domElement.style.display = 'block';
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
        container.appendChild(renderer.domElement);

        scene = new THREE.Scene();
        camera = new THREE.PerspectiveCamera(introState.camFov, width / Math.max(height, 1), 0.1, 40);
        camera.position.set(introState.camX, introState.camY, introState.camZ);
        camera.lookAt(_lookTarget);

        // Procedural Studio Environment Map for authentic metallic chrome reflections
        const pmrem = new THREE.PMREMGenerator(renderer);
        const roomEnv = new RoomEnvironment();
        envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
        scene.environment = envRenderTarget.texture;
        roomEnv.dispose();
        pmrem.dispose();

        // Calibrated 3-point studio light rig
        const hemiLight = new THREE.HemisphereLight('#F1F0E8', '#090B0A', 0.45);
        scene.add(hemiLight);

        const keyLight = new THREE.DirectionalLight('#F7F6F0', 1.85);
        keyLight.position.set(4.5, 5.2, 4.4);
        scene.add(keyLight);

        const fillLight = new THREE.DirectionalLight('#929890', 0.72);
        fillLight.position.set(-4.6, 1.4, 3.2);
        scene.add(fillLight);

        rimLight = new THREE.SpotLight('#B7E36B', 5.2, 16, 0.72, 0.85, 2);
        rimLight.position.set(-2.6, -1.5, -3.2);
        scene.add(rimLight);

        specularSweepLight = new THREE.PointLight('#F1F0E8', 3.4, 9, 2);
        specularSweepLight.position.set(-2.2, 1.2, 2.5);
        scene.add(specularSweepLight);

        // 1. Fullscreen Gravitational Lens + Volumetric Rays Backdrop
        backdropGeo = new THREE.PlaneGeometry(2, 2);
        backdropMat = createBackdropShaderMaterial(width, height);
        const backdropMesh = new THREE.Mesh(backdropGeo, backdropMat);
        backdropMesh.renderOrder = -10;
        backdropMesh.frustumCulled = false;
        scene.add(backdropMesh);

        // 2. Sculpted 3D Liquid Chrome Ribbons framing the central emblem
        ribbonsGroup = new THREE.Group();
        ribbonsGroup.position.set(0, 0.05, -0.35);
        scene.add(ribbonsGroup);

        const segT = isSw ? 104 : 196;
        const segR = isSw ? 10 : 16;

        const chromePts: THREE.Vector3[] = [];
        const chromeSteps = 48;
        for (let i = 0; i < chromeSteps; i++) {
          const t = (i / chromeSteps) * Math.PI * 2;
          const r = 1.68 + 0.24 * Math.cos(3 * t);
          chromePts.push(
            new THREE.Vector3(
              r * Math.cos(t) * 1.15,
              r * Math.sin(t) * 0.72 + 0.26 * Math.sin(2 * t),
              0.42 * Math.sin(3 * t + 0.4) - 0.18 * Math.cos(t)
            )
          );
        }
        chromeGeo = createIntroRibbonGeometry({
          points: chromePts,
          closed: true,
          tubularSegments: segT,
          radialSegments: segR,
          width: 0.145,
          thickness: 0.032,
          widthVariation: 0.34,
          lobeFreq: 3,
          twistTurns: 1,
          twistOffset: 0.25,
        });
        chromeMat = new THREE.MeshPhysicalMaterial({
          color: '#ECEDE8',
          metalness: 0.98,
          roughness: 0.075,
          anisotropy: 0.88,
          anisotropyRotation: 0.35,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          envMapIntensity: 1.65,
          transparent: true,
          opacity: 0,
        });
        chromeRibbonMesh = new THREE.Mesh(chromeGeo, chromeMat);
        chromeRibbonMesh.renderOrder = 1;
        ribbonsGroup.add(chromeRibbonMesh);

        const obsPts: THREE.Vector3[] = [];
        const obsSteps = 44;
        for (let i = 0; i < obsSteps; i++) {
          const t = (i / obsSteps) * Math.PI * 2;
          const r = 1.52 + 0.2 * Math.sin(2 * t + 0.6);
          obsPts.push(
            new THREE.Vector3(
              r * Math.cos(-t + 0.8) * 1.08,
              r * Math.sin(-t + 0.8) * 0.78 + 0.22 * Math.cos(2 * t),
              0.38 * Math.cos(2 * t - 0.3)
            )
          );
        }
        obsidianGeo = createIntroRibbonGeometry({
          points: obsPts,
          closed: true,
          tubularSegments: isSw ? 96 : 168,
          radialSegments: segR,
          width: 0.11,
          thickness: 0.026,
          widthVariation: 0.28,
          lobeFreq: 2,
          twistTurns: 1,
          twistOffset: 1.05,
        });
        obsidianMat = new THREE.MeshPhysicalMaterial({
          color: '#292F2A',
          metalness: 0.92,
          roughness: 0.24,
          anisotropy: 0.86,
          clearcoat: 0.55,
          clearcoatRoughness: 0.14,
          envMapIntensity: 1.38,
          transparent: true,
          opacity: 0,
        });
        obsidianRibbonMesh = new THREE.Mesh(obsidianGeo, obsidianMat);
        obsidianRibbonMesh.renderOrder = 1;
        ribbonsGroup.add(obsidianRibbonMesh);

        const filPts: THREE.Vector3[] = [];
        const filSteps = 40;
        for (let i = 0; i < filSteps; i++) {
          const t = (i / filSteps) * Math.PI * 2;
          const r = 1.42 + 0.16 * Math.cos(2 * t - 0.5);
          filPts.push(
            new THREE.Vector3(
              r * Math.cos(t + 0.45) * 1.12,
              r * Math.sin(t + 0.45) * 0.68 - 0.16 * Math.sin(3 * t),
              0.32 * Math.sin(2 * t + 0.3)
            )
          );
        }
        filamentGeo = createIntroRibbonGeometry({
          points: filPts,
          closed: true,
          tubularSegments: isSw ? 84 : 140,
          radialSegments: 10,
          width: 0.032,
          thickness: 0.011,
          widthVariation: 0.22,
          lobeFreq: 3,
          twistTurns: 2,
          twistOffset: 0,
        });
        filamentMat = new THREE.MeshStandardMaterial({
          color: '#B7E36B',
          metalness: 0.82,
          roughness: 0.18,
          emissive: '#B7E36B',
          emissiveIntensity: 0.22,
          envMapIntensity: 1.25,
          transparent: true,
          opacity: 0,
        });
        filamentRibbonMesh = new THREE.Mesh(filamentGeo, filamentMat);
        filamentRibbonMesh.renderOrder = 1;
        ribbonsGroup.add(filamentRibbonMesh);

        // 3. Depth-Layered Floating Metallic Bokeh Particles
        const particleCount = isSw ? 72 : 210;
        particleBundle = createMetallicParticleField(particleCount, pixelRatio);
        particleBundle.points.renderOrder = 2;
        scene.add(particleBundle.points);

        // 4. Sculpted 3D Metallic FINORA Monogram (True 3D ribbons forming the brand mark)
        monogramBundle = createFinora3DMonogram(isSw);
        scene.add(monogramBundle.group);

        // 5. Custom Geometric FINORA Wordmark beneath the 3D Symbol
        const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
        logoTextures = createLogoTextures(maxAniso);
        wordmarkGeo = new THREE.PlaneGeometry(1.78, 0.356);
        wordmarkMat = createWordmarkShaderMaterial(logoTextures);
        wordmarkMesh = new THREE.Mesh(wordmarkGeo, wordmarkMat);
        wordmarkMesh.renderOrder = 8;
        scene.add(wordmarkMesh);

        updateResponsiveScale();
        if (!isSw) {
          renderer.compile(scene, camera);
        }

        window.addEventListener('resize', handleResize);

        const startMs = performance.now();

        const renderFrame = (now: number) => {
          if (disposed || !renderer || !scene || !camera) return;
          const t = (now - startMs) / 1000;

          // Update cinematic camera dolly & subtle FOV breathing
          camera.position.set(introState.camX, introState.camY, introState.camZ);
          if (Math.abs(camera.fov - introState.camFov) > 0.005) {
            camera.fov = introState.camFov;
            camera.updateProjectionMatrix();
          }
          camera.lookAt(_lookTarget);

          if (backdropMat) {
            backdropMat.uniforms.uTime.value = t;
            backdropMat.uniforms.uAmbient.value = introState.ambient;
            backdropMat.uniforms.uRays.value = introState.rays;
            backdropMat.uniforms.uLens.value = introState.lens;
            backdropMat.uniforms.uPulse.value = introState.pulse;
            backdropMat.uniforms.uExpand.value = introState.expand;
            backdropMat.uniforms.uDissolve.value = introState.dissolve;
            backdropMat.uniforms.uCamOffset.value.set(introState.camX, introState.camY);
          }

          if (ribbonsGroup && chromeMat && obsidianMat && filamentMat) {
            ribbonsGroup.rotation.y = t * 0.14 - 0.18;
            ribbonsGroup.rotation.x = 0.24 + Math.sin(t * 0.45) * 0.05;
            ribbonsGroup.rotation.z = -0.1 + Math.cos(t * 0.38) * 0.04;
            ribbonsGroup.scale.setScalar(1.0 + introState.ribbonExpand * 0.48);

            if (chromeRibbonMesh) {
              chromeRibbonMesh.rotation.z = t * 0.08;
            }
            if (obsidianRibbonMesh) {
              obsidianRibbonMesh.rotation.y = -t * 0.1;
            }
            if (filamentRibbonMesh) {
              filamentRibbonMesh.rotation.x = t * 0.12;
            }

            const pulseGlow = Math.sin(introState.pulse * Math.PI);
            chromeMat.opacity = introState.ribbonOpacity * 0.96;
            obsidianMat.opacity = introState.ribbonOpacity * 0.92;
            filamentMat.opacity = introState.ribbonOpacity * 0.88;
            filamentMat.emissiveIntensity = 0.22 + pulseGlow * 0.85;
          }

          if (specularSweepLight) {
            specularSweepLight.position.x = introState.silverSweep * 3.2;
            specularSweepLight.position.y = 0.9 + Math.sin(t * 0.9) * 0.3;
          }

          if (rimLight) {
            rimLight.intensity = 4.6 + Math.sin(introState.pulse * Math.PI) * 5.8;
          }

          if (particleBundle) {
            particleBundle.material.uniforms.uTime.value = t;
            particleBundle.material.uniforms.uOpacity.value = introState.particlesOpacity;
            particleBundle.material.uniforms.uPulse.value = introState.pulse;
          }

          if (monogramBundle && wordmarkMesh && wordmarkMat) {
            updateResponsiveScale();

            monogramBundle.update({
              spineForm: introState.spineForm,
              crestForm: introState.crestForm,
              wingForm: introState.wingForm,
              ridgeReveal: introState.ridgeReveal,
              silverSweep: introState.silverSweep,
              limeSweep: introState.limeSweep,
              pulse: introState.pulse,
              dissolve: introState.dissolve,
              time: t,
            });

            _camTargetPos.set(
              camera.position.x * 0.35,
              camera.position.y * 0.35,
              camera.position.z
            );
            wordmarkMesh.lookAt(_camTargetPos);

            wordmarkMat.uniforms.uWordmarkReveal.value = introState.wordmarkReveal;
            wordmarkMat.uniforms.uMetallicSweep.value = introState.metallicSweep;
            wordmarkMat.uniforms.uLimeSweep.value = introState.limeSweep;
            wordmarkMat.uniforms.uPulse.value = introState.pulse;
            wordmarkMat.uniforms.uDissolve.value = introState.dissolve;
          }

          renderer.render(scene, camera);

          if (isSw) {
            const gl = renderer.getContext() as WebGL2RenderingContext;
            const sync = typeof gl.fenceSync === 'function'
              ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
              : null;
            gl.flush();
            if (sync) {
              const poll = () => {
                if (disposed) {
                  gl.deleteSync(sync);
                  return;
                }
                const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
                if (status === gl.UNSIGNALED) {
                  syncTimerId = window.setTimeout(poll, 5);
                } else {
                  gl.deleteSync(sync);
                  syncTimerId = window.setTimeout(() => {
                    if (!disposed) renderFrame(performance.now());
                  }, 60);
                }
              };
              syncTimerId = window.setTimeout(poll, 5);
            } else {
              syncTimerId = window.setTimeout(() => {
                if (!disposed) renderFrame(performance.now());
              }, 80);
            }
          } else {
            rafId = requestAnimationFrame(renderFrame);
          }
        };

        rafId = requestAnimationFrame(renderFrame);
      } catch {
        webglActive = false;
        setUseFallback(true);
      }
    }

    let completed = false;
    const finishIntro = () => {
      if (completed || disposed) return;
      completed = true;
      onHandoffRef.current?.();
      onCompleteRef.current();
    };

    // Master GSAP Timeline: Choreographed multi-stage cinematic reveal -> focal pulse -> continuous handoff
    const tl = gsap.timeline({
      defaults: { ease: 'power3.out' },
      onComplete: finishIntro,
    });

    const failsafeTimerId = window.setTimeout(() => {
      finishIntro();
    }, 5600);

    if (!webglActive) {
      if (
        fallbackWrapRef.current &&
        fallbackCrestRef.current &&
        fallbackWordmarkRef.current &&
        fallbackHairlineRef.current
      ) {
        gsap.set(fallbackWrapRef.current, { opacity: 1, scale: 1, filter: 'blur(0px)' });
        gsap.set(fallbackCrestRef.current, { opacity: 0, scale: 0.9, y: 8, filter: 'blur(6px)' });
        gsap.set(fallbackWordmarkRef.current, { opacity: 0, y: 6, filter: 'blur(4px)' });
        gsap.set(fallbackHairlineRef.current, { opacity: 0, scaleX: 0 });
        if (fallbackRingOuterRef.current && fallbackRingInnerRef.current) {
          gsap.set(fallbackRingOuterRef.current, { opacity: 0, scale: 0.7 });
          gsap.set(fallbackRingInnerRef.current, { opacity: 0, scale: 0.6 });
        }

        tl.to(fallbackCrestRef.current, {
          opacity: 1,
          scale: 1,
          y: 0,
          filter: 'blur(0px)',
          duration: 1.0,
        }, 0.4)
          .to(fallbackWordmarkRef.current, {
            opacity: 1,
            y: 0,
            filter: 'blur(0px)',
            duration: 0.95,
          }, 0.75)
          .to(fallbackHairlineRef.current, {
            opacity: 1,
            scaleX: 1,
            duration: 0.8,
          }, 1.05);

        if (fallbackRingOuterRef.current && fallbackRingInnerRef.current) {
          tl.to(fallbackRingOuterRef.current, { opacity: 0.6, scale: 1, duration: 1.3 }, 0.35)
            .to(fallbackRingInnerRef.current, { opacity: 0.4, scale: 1, duration: 1.2 }, 0.5);
        }

        tl.call(() => onHandoffRef.current?.(), undefined, 2.35)
          .to(fallbackWrapRef.current, {
            opacity: 0,
            scale: 1.08,
            filter: 'blur(10px)',
            duration: 0.9,
            ease: 'power2.inOut',
          }, 2.35)
          .to(rootEl, { opacity: 0, duration: 0.85, ease: 'power2.inOut' }, 2.45);
      } else {
        tl.to({}, { duration: 1.8 })
          .call(() => onHandoffRef.current?.())
          .to(rootEl, { opacity: 0, duration: 0.65, ease: 'power2.inOut' });
      }
    } else {
      // STAGE 1 — Atmospheric Opening: nearly black screen, silver light reflection & metallic particles
      tl.to(introState, { ambient: 1, rays: 0.85, duration: 0.95, ease: 'sine.inOut' }, 0.05)
        .to(introState, { particlesOpacity: 0.95, duration: 1.2, ease: 'power2.out' }, 0.14)
        // STAGE 2 — Symbol Formation: metallic ribbons emerge, curve and assemble the 3D monogram
        .to(
          introState,
          {
            camX: 0,
            camY: 0.02,
            camZ: 4.35,
            camFov: 35.5,
            duration: 1.65,
            ease: 'power2.inOut',
          },
          0.32
        )
        .to(introState, { lens: 0.95, duration: 1.35, ease: 'power2.inOut' }, 0.35)
        .to(introState, { spineForm: 1, duration: 0.88, ease: 'power2.out' }, 0.42)
        .to(introState, { crestForm: 1, duration: 1.15, ease: 'power2.inOut' }, 0.56)
        .to(introState, { wingForm: 1, duration: 1.02, ease: 'power3.out' }, 0.95)
        .to(introState, { silverSweep: 1.35, duration: 1.4, ease: 'sine.inOut' }, 0.85)
        .to(introState, { ribbonOpacity: 0.92, duration: 1.35, ease: 'power2.out' }, 0.72)
        // STAGE 3 — Wordmark Reveal: FINORA appears beneath symbol + silver light sweep across letters
        .to(introState, { wordmarkReveal: 1, duration: 0.9, ease: 'power3.out' }, 1.68)
        .to(introState, { metallicSweep: 1.05, duration: 1.25, ease: 'sine.inOut' }, 1.72)
        // STAGE 4 — Cinematic Finish: restrained #B7E36B highlight passes across symbol & camera pulls back
        .to(introState, { ridgeReveal: 1, duration: 0.75, ease: 'power2.out' }, 2.35)
        .to(introState, { limeSweep: 1.35, duration: 0.95, ease: 'sine.inOut' }, 2.42)
        .to(introState, { pulse: 1, duration: 0.58, ease: 'sine.inOut' }, 2.52)
        .to(introState, { pulse: 0, duration: 0.55, ease: 'sine.out' }, 3.1)
        .to(
          introState,
          {
            camZ: 5.55,
            camFov: 38.5,
            duration: 1.45,
            ease: 'power2.inOut',
          },
          2.65
        )
        // Seamless Handoff into FINORA Dashboard
        .call(() => onHandoffRef.current?.(), undefined, 3.3)
        .to(
          introState,
          {
            expand: 1,
            dissolve: 1,
            ribbonExpand: 1,
            ribbonOpacity: 0,
            particlesOpacity: 0,
            duration: 1.0,
            ease: 'power2.inOut',
          },
          3.3
        )
        .to(rootEl, { opacity: 0, duration: 0.85, ease: 'power2.inOut' }, 3.45);
    }

    if (skipBtnRef.current) {
      gsap.fromTo(
        skipBtnRef.current,
        { opacity: 0, y: 6 },
        { opacity: 0.75, y: 0, duration: 0.55, delay: 0.35, ease: 'power2.out' }
      );
    }

    let skipped = false;
    skipActionRef.current = () => {
      if (skipped || disposed) return;
      skipped = true;
      tl.kill();
      onHandoffRef.current?.();
      gsap.to(introState, {
        expand: 1,
        dissolve: 1,
        ribbonOpacity: 0,
        particlesOpacity: 0,
        duration: 0.45,
        ease: 'power2.inOut',
      });
      gsap.to(rootEl, {
        opacity: 0,
        duration: 0.48,
        ease: 'power2.inOut',
        onComplete: finishIntro,
      });
    };

    return () => {
      disposed = true;
      tl.kill();
      cancelAnimationFrame(rafId);
      clearTimeout(syncTimerId);
      clearTimeout(failsafeTimerId);
      window.removeEventListener('resize', handleResize);

      if (logoTextures) {
        logoTextures.wordmarkTex.dispose();
      }
      if (monogramBundle) {
        for (const g of monogramBundle.geometries) g.dispose();
        for (const m of monogramBundle.materials) m.dispose();
      }
      backdropGeo?.dispose();
      backdropMat?.dispose();
      wordmarkGeo?.dispose();
      wordmarkMat?.dispose();
      chromeGeo?.dispose();
      obsidianGeo?.dispose();
      filamentGeo?.dispose();
      chromeMat?.dispose();
      obsidianMat?.dispose();
      filamentMat?.dispose();
      particleBundle?.geometry.dispose();
      particleBundle?.material.dispose();
      envRenderTarget?.dispose();

      if (renderer) {
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container?.removeChild(renderer.domElement);
        }
      }
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#050605] overflow-hidden"
      aria-label="FINORA Opening Sequence"
    >
      <h1 className="sr-only">FINORA — Personal Financial Ledger</h1>

      {/* 3D WebGL Scene: Volumetric Rays, Gravitational Lens, Liquid Chrome Ribbons, Bokeh Particles & Integrated Logo */}
      <div ref={mountRef} className="absolute inset-0 pointer-events-none" />

      {/* Accessible Reduced-Motion / Zero-WebGL Fallback */}
      {useFallback && (
        <>
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none flex items-center justify-center"
          >
            <div
              ref={fallbackRingOuterRef}
              className="w-72 h-72 sm:w-96 sm:h-96 rounded-full border border-[#B7E36B]/30 shadow-[0_0_90px_rgba(183,227,107,0.14)]"
            />
            <div
              ref={fallbackRingInnerRef}
              className="absolute w-52 h-52 sm:w-64 sm:h-64 rounded-full border border-[#F1F0E8]/22"
            />
          </div>

          <div
            ref={fallbackWrapRef}
            className="relative z-10 flex flex-col items-center text-center select-none px-6"
          >
            <div
              ref={fallbackCrestRef}
              className="relative p-3.5 rounded-2xl bg-[#101211]/90 border border-[#303631] shadow-[0_0_60px_rgba(183,227,107,0.12)]"
            >
              <FinoraBrandMark framed={false} className="w-14 h-14 sm:w-16 sm:h-16" />
            </div>

            <div ref={fallbackWordmarkRef} className="mt-5">
              <FinoraWordmark className="h-6 sm:h-7 w-auto" />
            </div>

            <div
              ref={fallbackHairlineRef}
              className="mt-3 h-px w-24 bg-gradient-to-r from-transparent via-[#B7E36B] to-transparent origin-center"
            />
          </div>
        </>
      )}

      {/* Subtle Skip Control (non-obtrusive, fades in softly) */}
      <button
        ref={skipBtnRef}
        type="button"
        onClick={() => skipActionRef.current?.()}
        className="fixed bottom-6 right-6 z-20 min-h-[40px] px-3 py-2 text-xs font-medium text-[#929890] hover:text-[#F1F0E8] transition-colors cursor-pointer opacity-0"
      >
        Skip Intro
      </button>
    </div>
  );
}
