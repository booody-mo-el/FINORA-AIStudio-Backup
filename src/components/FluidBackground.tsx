import { memo, useEffect, useRef, useState } from 'react';
import { getDevicePerformanceProfile } from '../utils/devicePerformance';

interface FluidBackgroundProps {
  className?: string;
  active?: boolean;
}

export const FluidBackground = memo(function FluidBackground({
  className = '',
  active = true,
}: FluidBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallbackMode, setFallbackMode] = useState(() => {
    const profile = getDevicePerformanceProfile();
    return profile.tier !== 'high' || !profile.webgl2Supported || !profile.hasColorBufferFloat;
  });
  const [hasActivated, setHasActivated] = useState(active);
  const [webglReady, setWebglReady] = useState(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  const resumeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (active) {
      if (!hasActivated) {
        setHasActivated(true);
      }
      resumeRef.current?.();
    }
  }, [active, hasActivated]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || fallbackMode || !hasActivated) return;

    const profile = getDevicePerformanceProfile();
    if (profile.tier !== 'high' || !profile.webgl2Supported || !profile.hasColorBufferFloat) {
      setFallbackMode(true);
      return;
    }

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      depth: false,
      stencil: false,
      antialias: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    }) as WebGL2RenderingContext | null;

    if (!gl) {
      setFallbackMode(true);
      return;
    }

    const colorBufferFloat = gl.getExtension('EXT_color_buffer_float');
    if (!colorBufferFloat) {
      setFallbackMode(true);
      return;
    }

    const halfFloatTexType = gl.HALF_FLOAT;
    const rgba16f = gl.RGBA16F;
    const rg16f = gl.RG16F;
    const r16f = gl.R16F;
    const texType = halfFloatTexType;
    const linearFilter =
      gl.getExtension('OES_texture_half_float_linear') || colorBufferFloat ? gl.LINEAR : gl.NEAREST;

    const simRes = profile.isMobileViewport ? 64 : 96;
    const dyeRes = profile.isMobileViewport ? 256 : 384;
    const jacobiIterations = 10;
    const maxDpr = 1.35;
    const minFrameMs = 1000 / 60 - 2;

    const baseVertexShader = `#version 300 es
      precision highp float;
      in vec2 aPosition;
      out vec2 vUv;
      out vec2 vL;
      out vec2 vR;
      out vec2 vT;
      out vec2 vB;
      uniform vec2 texelSize;
      void main () {
        vUv = aPosition * 0.5 + 0.5;
        vL = vUv - vec2(texelSize.x, 0.0);
        vR = vUv + vec2(texelSize.x, 0.0);
        vT = vUv + vec2(0.0, texelSize.y);
        vB = vUv - vec2(0.0, texelSize.y);
        gl_Position = vec4(aPosition, 0.0, 1.0);
      }
    `;

    const splatShaderSrc = `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 fragColor;
      uniform sampler2D uTarget;
      uniform float aspectRatio;
      uniform vec3 color;
      uniform vec2 point;
      uniform float radius;
      void main () {
        vec2 p = vUv - point.xy;
        p.x *= aspectRatio;
        vec3 splat = exp(-dot(p, p) / radius) * color;
        vec3 base = texture(uTarget, vUv).xyz;
        fragColor = vec4(base + splat, 1.0);
      }
    `;

    const advectionShaderSrc = `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 fragColor;
      uniform sampler2D uVelocity;
      uniform sampler2D uSource;
      uniform vec2 texelSize;
      uniform float dt;
      uniform float dissipation;
      void main () {
        vec2 coord = vUv - dt * texture(uVelocity, vUv).xy * texelSize;
        vec4 result = texture(uSource, coord);
        float decay = 1.0 + dissipation * dt;
        fragColor = result / decay;
      }
    `;

    const divergenceShaderSrc = `#version 300 es
      precision mediump float;
      in vec2 vUv;
      in vec2 vL;
      in vec2 vR;
      in vec2 vT;
      in vec2 vB;
      out vec4 fragColor;
      uniform sampler2D uVelocity;
      void main () {
        float L = texture(uVelocity, vL).x;
        float R = texture(uVelocity, vR).x;
        float T = texture(uVelocity, vT).y;
        float B = texture(uVelocity, vB).y;
        vec2 C = texture(uVelocity, vUv).xy;
        if (vL.x < 0.0) { L = -C.x; }
        if (vR.x > 1.0) { R = -C.x; }
        if (vT.y > 1.0) { T = -C.y; }
        if (vB.y < 0.0) { B = -C.y; }
        float div = 0.5 * (R - L + T - B);
        fragColor = vec4(div, 0.0, 0.0, 1.0);
      }
    `;

    const curlShaderSrc = `#version 300 es
      precision mediump float;
      in vec2 vUv;
      in vec2 vL;
      in vec2 vR;
      in vec2 vT;
      in vec2 vB;
      out vec4 fragColor;
      uniform sampler2D uVelocity;
      void main () {
        float L = texture(uVelocity, vL).y;
        float R = texture(uVelocity, vR).y;
        float T = texture(uVelocity, vT).x;
        float B = texture(uVelocity, vB).x;
        float vorticity = R - L - T + B;
        fragColor = vec4(0.5 * vorticity, 0.0, 0.0, 1.0);
      }
    `;

    const vorticityShaderSrc = `#version 300 es
      precision highp float;
      in vec2 vUv;
      in vec2 vL;
      in vec2 vR;
      in vec2 vT;
      in vec2 vB;
      out vec4 fragColor;
      uniform sampler2D uVelocity;
      uniform sampler2D uCurl;
      uniform float curl;
      uniform float dt;
      void main () {
        float L = texture(uCurl, vL).x;
        float R = texture(uCurl, vR).x;
        float T = texture(uCurl, vT).x;
        float B = texture(uCurl, vB).x;
        float C = texture(uCurl, vUv).x;
        vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
        force /= length(force) + 0.0001;
        force *= curl * C;
        force.y *= -1.0;
        vec2 vel = texture(uVelocity, vUv).xy;
        fragColor = vec4(vel + force * dt, 0.0, 1.0);
      }
    `;

    const pressureShaderSrc = `#version 300 es
      precision mediump float;
      in vec2 vUv;
      in vec2 vL;
      in vec2 vR;
      in vec2 vT;
      in vec2 vB;
      out vec4 fragColor;
      uniform sampler2D uPressure;
      uniform sampler2D uDivergence;
      void main () {
        float L = texture(uPressure, vL).x;
        float R = texture(uPressure, vR).x;
        float T = texture(uPressure, vT).x;
        float B = texture(uPressure, vB).x;
        float divergence = texture(uDivergence, vUv).x;
        float pressure = (L + R + B + T - divergence) * 0.25;
        fragColor = vec4(pressure, 0.0, 0.0, 1.0);
      }
    `;

    const gradientSubtractShaderSrc = `#version 300 es
      precision mediump float;
      in vec2 vUv;
      in vec2 vL;
      in vec2 vR;
      in vec2 vT;
      in vec2 vB;
      out vec4 fragColor;
      uniform sampler2D uPressure;
      uniform sampler2D uVelocity;
      void main () {
        float L = texture(uPressure, vL).x;
        float R = texture(uPressure, vR).x;
        float T = texture(uPressure, vT).x;
        float B = texture(uPressure, vB).x;
        vec2 velocity = texture(uVelocity, vUv).xy;
        velocity.xy -= vec2(R - L, T - B);
        fragColor = vec4(velocity, 0.0, 1.0);
      }
    `;

    const clearShaderSrc = `#version 300 es
      precision mediump float;
      in vec2 vUv;
      out vec4 fragColor;
      uniform sampler2D uTexture;
      uniform float value;
      void main () {
        fragColor = value * texture(uTexture, vUv);
      }
    `;

    const displayShaderSrc = `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 fragColor;
      uniform sampler2D uTexture;
      void main () {
        vec3 c = texture(uTexture, vUv).rgb;
        float lum = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
        // Subtle atmospheric blend keeping text 100% legible over #101211
        vec3 tinted = c * 0.34;
        fragColor = vec4(tinted, lum * 0.42);
      }
    `;

    function compileShader(type: number, source: string): WebGLShader | null {
      const shader = gl!.createShader(type);
      if (!shader) return null;
      gl!.shaderSource(shader, source);
      gl!.compileShader(shader);
      if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) {
        gl!.deleteShader(shader);
        return null;
      }
      return shader;
    }

    interface ProgramWrapper {
      program: WebGLProgram;
      uniforms: Record<string, WebGLUniformLocation | null>;
    }

    function createProgram(vsSource: string, fsSource: string): ProgramWrapper | null {
      const vs = compileShader(gl!.VERTEX_SHADER, vsSource);
      const fs = compileShader(gl!.FRAGMENT_SHADER, fsSource);
      if (!vs || !fs) return null;
      const program = gl!.createProgram();
      if (!program) return null;
      gl!.attachShader(program, vs);
      gl!.attachShader(program, fs);
      gl!.linkProgram(program);
      gl!.deleteShader(vs);
      gl!.deleteShader(fs);
      if (!gl!.getProgramParameter(program, gl!.LINK_STATUS)) {
        gl!.deleteProgram(program);
        return null;
      }
      const uniforms: Record<string, WebGLUniformLocation | null> = {};
      const count = gl!.getProgramParameter(program, gl!.ACTIVE_UNIFORMS);
      for (let i = 0; i < count; i++) {
        const info = gl!.getActiveUniform(program, i);
        if (info) {
          uniforms[info.name] = gl!.getUniformLocation(program, info.name);
        }
      }
      return { program, uniforms };
    }

    const splatProg = createProgram(baseVertexShader, splatShaderSrc);
    const advectProg = createProgram(baseVertexShader, advectionShaderSrc);
    const divProg = createProgram(baseVertexShader, divergenceShaderSrc);
    const curlProg = createProgram(baseVertexShader, curlShaderSrc);
    const vortProg = createProgram(baseVertexShader, vorticityShaderSrc);
    const pressProg = createProgram(baseVertexShader, pressureShaderSrc);
    const gradProg = createProgram(baseVertexShader, gradientSubtractShaderSrc);
    const clearProg = createProgram(baseVertexShader, clearShaderSrc);
    const displayProg = createProgram(baseVertexShader, displayShaderSrc);

    if (
      !splatProg ||
      !advectProg ||
      !divProg ||
      !curlProg ||
      !vortProg ||
      !pressProg ||
      !gradProg ||
      !clearProg ||
      !displayProg
    ) {
      setFallbackMode(true);
      return;
    }

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    const ibo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);

    interface FBO {
      texture: WebGLTexture;
      fbo: WebGLFramebuffer;
      width: number;
      height: number;
      texelSizeX: number;
      texelSizeY: number;
      attach: (unit: number) => number;
    }

    interface DoubleFBO {
      read: FBO;
      write: FBO;
      swap: () => void;
    }

    function createFBO(w: number, h: number, internalFormat: number, format: number, filter: number): FBO {
      const texture = gl!.createTexture()!;
      gl!.activeTexture(gl!.TEXTURE0);
      gl!.bindTexture(gl!.TEXTURE_2D, texture);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, filter);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, filter);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
      gl!.texImage2D(gl!.TEXTURE_2D, 0, internalFormat, w, h, 0, format, texType, null);

      const fbo = gl!.createFramebuffer()!;
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbo);
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, texture, 0);
      if (gl!.checkFramebufferStatus(gl!.FRAMEBUFFER) !== gl!.FRAMEBUFFER_COMPLETE) {
        gl!.deleteFramebuffer(fbo);
        gl!.deleteTexture(texture);
        throw new Error('Incomplete WebGL2 float framebuffer');
      }
      gl!.viewport(0, 0, w, h);
      gl!.clear(gl!.COLOR_BUFFER_BIT);

      return {
        texture,
        fbo,
        width: w,
        height: h,
        texelSizeX: 1.0 / w,
        texelSizeY: 1.0 / h,
        attach(unit: number) {
          gl!.activeTexture(gl!.TEXTURE0 + unit);
          gl!.bindTexture(gl!.TEXTURE_2D, texture);
          return unit;
        },
      };
    }

    function createDoubleFBO(w: number, h: number, internalFormat: number, format: number, filter: number): DoubleFBO {
      let fbo1 = createFBO(w, h, internalFormat, format, filter);
      let fbo2 = createFBO(w, h, internalFormat, format, filter);
      return {
        get read() {
          return fbo1;
        },
        get write() {
          return fbo2;
        },
        swap() {
          const tmp = fbo1;
          fbo1 = fbo2;
          fbo2 = tmp;
        },
      };
    }

    const aspect = Math.max(canvas.clientWidth, 1) / Math.max(canvas.clientHeight, 1);
    const simW = Math.round(aspect >= 1 ? simRes * aspect : simRes);
    const simH = Math.round(aspect >= 1 ? simRes : simRes / aspect);
    const dyeW = Math.round(aspect >= 1 ? dyeRes * aspect : dyeRes);
    const dyeH = Math.round(aspect >= 1 ? dyeRes : dyeRes / aspect);

    let velocity: DoubleFBO;
    let dye: DoubleFBO;
    let divergence: FBO;
    let curl: FBO;
    let pressure: DoubleFBO;
    try {
      velocity = createDoubleFBO(simW, simH, rg16f, gl.RG, linearFilter);
      dye = createDoubleFBO(dyeW, dyeH, rgba16f, gl.RGBA, linearFilter);
      divergence = createFBO(simW, simH, r16f, gl.RED, gl.NEAREST);
      curl = createFBO(simW, simH, r16f, gl.RED, gl.NEAREST);
      pressure = createDoubleFBO(simW, simH, r16f, gl.RED, gl.NEAREST);
    } catch {
      setFallbackMode(true);
      return;
    }

    function blit(target: FBO | null) {
      if (target === null) {
        gl!.viewport(0, 0, gl!.drawingBufferWidth, gl!.drawingBufferHeight);
        gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
      } else {
        gl!.viewport(0, 0, target.width, target.height);
        gl!.bindFramebuffer(gl!.FRAMEBUFFER, target.fbo);
      }
      gl!.drawElements(gl!.TRIANGLES, 6, gl!.UNSIGNED_SHORT, 0);
    }

    function splat(x: number, y: number, dx: number, dy: number, color: [number, number, number]) {
      gl!.useProgram(splatProg!.program);
      gl!.uniform1i(splatProg!.uniforms.uTarget, velocity.read.attach(0));
      gl!.uniform1f(splatProg!.uniforms.aspectRatio, canvas!.width / Math.max(canvas!.height, 1));
      gl!.uniform2f(splatProg!.uniforms.point, x, y);
      gl!.uniform3f(splatProg!.uniforms.color, dx, dy, 0.0);
      gl!.uniform1f(splatProg!.uniforms.radius, 0.0022);
      gl!.uniform2f(splatProg!.uniforms.texelSize, velocity.read.texelSizeX, velocity.read.texelSizeY);
      blit(velocity.write);
      velocity.swap();

      gl!.uniform1i(splatProg!.uniforms.uTarget, dye.read.attach(0));
      gl!.uniform3f(splatProg!.uniforms.color, color[0], color[1], color[2]);
      gl!.uniform1f(splatProg!.uniforms.radius, 0.0045);
      gl!.uniform2f(splatProg!.uniforms.texelSize, dye.read.texelSizeX, dye.read.texelSizeY);
      blit(dye.write);
      dye.swap();
    }

    let cachedRect: DOMRect = canvas.getBoundingClientRect();

    const resizeCanvas = () => {
      cachedRect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      const w = Math.max(Math.floor(cachedRect.width * dpr), 1);
      const h = Math.max(Math.floor(cachedRect.height * dpr), 1);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    resizeCanvas();

    const updateRectOnScroll = () => {
      cachedRect = canvas.getBoundingClientRect();
    };

    // Restrained FINORA brand fluid colors: #B7E36B (lime green) & #F1F0E8 (warm ivory)
    const palette: Array<[number, number, number]> = [
      [0.42, 0.56, 0.22], // Muted acid green
      [0.52, 0.52, 0.48], // Warm ivory mist
      [0.32, 0.44, 0.18], // Deep moss green
    ];
    let colorIndex = 0;

    // Seed gentle initial fluid wisps
    splat(0.28, 0.55, 18, 8, palette[0]);
    splat(0.72, 0.45, -16, -6, palette[1]);

    const pointer = {
      x: 0.5,
      y: 0.5,
      prevX: 0.5,
      prevY: 0.5,
      moved: false,
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!activeRef.current || cachedRect.width <= 0 || cachedRect.height <= 0) return;
      if (
        e.clientX < cachedRect.left ||
        e.clientX > cachedRect.right ||
        e.clientY < cachedRect.top ||
        e.clientY > cachedRect.bottom
      ) {
        return;
      }
      const nx = (e.clientX - cachedRect.left) / cachedRect.width;
      const ny = 1.0 - (e.clientY - cachedRect.top) / cachedRect.height;
      pointer.prevX = pointer.x;
      pointer.prevY = pointer.y;
      pointer.x = nx;
      pointer.y = ny;
      pointer.moved = true;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', resizeCanvas, { passive: true });
    window.addEventListener('scroll', updateRectOnScroll, { passive: true });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => resizeCanvas())
        : null;
    resizeObserver?.observe(canvas);

    let rafId = 0;
    let lastTime = performance.now();
    let lastFrameRenderTime = 0;
    let ambientTimer = 0;
    let isInViewport = true;
    let isTabVisible = document.visibilityState === 'visible';
    let disposed = false;

    const shouldAnimate = () => !disposed && activeRef.current && isInViewport && isTabVisible;

    const step = (now: number) => {
      if (!shouldAnimate()) {
        rafId = 0;
        return;
      }

      if (lastFrameRenderTime !== 0 && now - lastFrameRenderTime < minFrameMs) {
        rafId = requestAnimationFrame(step);
        return;
      }
      lastFrameRenderTime = now;

      const dt = Math.min((now - lastTime) / 1000, 0.033);
      lastTime = now;

      if (pointer.moved) {
        const dx = (pointer.x - pointer.prevX) * 260;
        const dy = (pointer.y - pointer.prevY) * 260;
        if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
          colorIndex = (colorIndex + 1) % palette.length;
          splat(pointer.x, pointer.y, dx, dy, palette[colorIndex]);
        }
        pointer.moved = false;
      }

      // Gentle ambient drift every ~3.2s so hero feels softly alive
      ambientTimer += dt;
      if (ambientTimer > 3.2) {
        ambientTimer = 0;
        const angle = now * 0.001;
        splat(
          0.5 + Math.cos(angle) * 0.25,
          0.5 + Math.sin(angle * 0.8) * 0.2,
          Math.cos(angle + 1.2) * 14,
          Math.sin(angle + 1.2) * 14,
          palette[0]
        );
      }

      // Curl
      gl.useProgram(curlProg.program);
      gl.uniform2f(curlProg.uniforms.texelSize, velocity.read.texelSizeX, velocity.read.texelSizeY);
      gl.uniform1i(curlProg.uniforms.uVelocity, velocity.read.attach(0));
      blit(curl);

      // Vorticity confinement
      gl.useProgram(vortProg.program);
      gl.uniform2f(vortProg.uniforms.texelSize, velocity.read.texelSizeX, velocity.read.texelSizeY);
      gl.uniform1i(vortProg.uniforms.uVelocity, velocity.read.attach(0));
      gl.uniform1i(vortProg.uniforms.uCurl, curl.attach(1));
      gl.uniform1f(vortProg.uniforms.curl, 18.0);
      gl.uniform1f(vortProg.uniforms.dt, dt);
      blit(velocity.write);
      velocity.swap();

      // Divergence
      gl.useProgram(divProg.program);
      gl.uniform2f(divProg.uniforms.texelSize, velocity.read.texelSizeX, velocity.read.texelSizeY);
      gl.uniform1i(divProg.uniforms.uVelocity, velocity.read.attach(0));
      blit(divergence);

      // Clear pressure
      gl.useProgram(clearProg.program);
      gl.uniform1i(clearProg.uniforms.uTexture, pressure.read.attach(0));
      gl.uniform1f(clearProg.uniforms.value, 0.8);
      gl.uniform2f(clearProg.uniforms.texelSize, pressure.read.texelSizeX, pressure.read.texelSizeY);
      blit(pressure.write);
      pressure.swap();

      // Pressure solve (tier-calibrated Jacobi iterations)
      gl.useProgram(pressProg.program);
      gl.uniform2f(pressProg.uniforms.texelSize, velocity.read.texelSizeX, velocity.read.texelSizeY);
      gl.uniform1i(pressProg.uniforms.uDivergence, divergence.attach(0));
      for (let i = 0; i < jacobiIterations; i++) {
        gl.uniform1i(pressProg.uniforms.uPressure, pressure.read.attach(1));
        blit(pressure.write);
        pressure.swap();
      }

      // Gradient subtract
      gl.useProgram(gradProg.program);
      gl.uniform2f(gradProg.uniforms.texelSize, velocity.read.texelSizeX, velocity.read.texelSizeY);
      gl.uniform1i(gradProg.uniforms.uPressure, pressure.read.attach(0));
      gl.uniform1i(gradProg.uniforms.uVelocity, velocity.read.attach(1));
      blit(velocity.write);
      velocity.swap();

      // Advect velocity
      gl.useProgram(advectProg.program);
      gl.uniform2f(advectProg.uniforms.texelSize, velocity.read.texelSizeX, velocity.read.texelSizeY);
      gl.uniform1i(advectProg.uniforms.uVelocity, velocity.read.attach(0));
      gl.uniform1i(advectProg.uniforms.uSource, velocity.read.attach(0));
      gl.uniform1f(advectProg.uniforms.dt, dt);
      gl.uniform1f(advectProg.uniforms.dissipation, 0.45);
      blit(velocity.write);
      velocity.swap();

      // Advect dye
      gl.uniform2f(advectProg.uniforms.texelSize, dye.read.texelSizeX, dye.read.texelSizeY);
      gl.uniform1i(advectProg.uniforms.uVelocity, velocity.read.attach(0));
      gl.uniform1i(advectProg.uniforms.uSource, dye.read.attach(1));
      gl.uniform1f(advectProg.uniforms.dissipation, 0.95);
      blit(dye.write);
      dye.swap();

      // Display pass
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(displayProg.program);
      gl.uniform1i(displayProg.uniforms.uTexture, dye.read.attach(0));
      gl.uniform2f(displayProg.uniforms.texelSize, dye.read.texelSizeX, dye.read.texelSizeY);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.BLEND);

      rafId = requestAnimationFrame(step);
    };

    const resumeIfNeeded = () => {
      if (shouldAnimate() && rafId === 0) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(step);
      }
    };
    resumeRef.current = resumeIfNeeded;

    const onVisibilityChange = () => {
      isTabVisible = document.visibilityState === 'visible';
      if (isTabVisible) resumeIfNeeded();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              if (entry) {
                isInViewport = entry.isIntersecting;
                if (isInViewport) resumeIfNeeded();
              }
            },
            { threshold: 0.02 }
          )
        : null;
    observer?.observe(canvas);

    if (shouldAnimate()) {
      setWebglReady(true);
      rafId = requestAnimationFrame(step);
    }

    return () => {
      disposed = true;
      resumeRef.current = null;
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      resizeObserver?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', resizeCanvas);
      window.removeEventListener('scroll', updateRectOnScroll);
      [velocity.read, velocity.write, dye.read, dye.write, divergence, curl, pressure.read, pressure.write].forEach(
        (fbo) => {
          gl.deleteTexture(fbo.texture);
          gl.deleteFramebuffer(fbo.fbo);
        }
      );
      [splatProg, advectProg, divProg, curlProg, vortProg, pressProg, gradProg, clearProg, displayProg].forEach(
        (p) => gl.deleteProgram(p.program)
      );
      gl.deleteBuffer(vbo);
      gl.deleteBuffer(ibo);
      gl.deleteVertexArray(vao);
    };
  }, [fallbackMode, hasActivated]);

  if (fallbackMode || !hasActivated) {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none ${className}`}
        style={{
          background:
            'radial-gradient(60% 55% at 22% 35%, rgba(183, 227, 107, 0.08) 0%, rgba(241, 240, 232, 0.025) 45%, rgba(16, 18, 17, 0) 100%)',
        }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none block w-full h-full transition-opacity duration-500 ${
        webglReady ? 'opacity-100' : 'opacity-0'
      } ${className}`}
    />
  );
});
