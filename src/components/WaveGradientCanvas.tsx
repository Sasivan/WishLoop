import { useEffect, useRef } from 'react';

interface WaveGradientCanvasProps {
  theme: 'light' | 'dark';
  className?: string;
}

const VERTEX_SHADER_SRC = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

// Adapted from Saasto Wave Gradient GLSL shader
const FRAGMENT_SHADER_SRC = `
precision highp float;
varying vec2 v_uv;
uniform vec2 u_resolution;
uniform float u_time;
uniform vec3 u_c0;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;

#define S(a,b,t) smoothstep(a,b,t)

mat2 Rot(float a) {
  float s = sin(a), c = cos(a);
  return mat2(c, -s, s, c);
}

vec2 hash(vec2 p) {
  vec2 k1 = vec2(2127.1 + 32.0 * 13.37, 81.17 + 32.0 * 7.31);
  vec2 k2 = vec2(1269.5 + 32.0 * 11.13, 283.37 + 32.0 * 5.79);
  p = vec2(dot(p, k1), dot(p, k2));
  return fract(sin(p) * (43758.5453 + 32.0 * 1.618));
}

float noise(in vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float n = mix(
    mix(dot(-1.0 + 2.0 * hash(i), f),
        dot(-1.0 + 2.0 * hash(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
    mix(dot(-1.0 + 2.0 * hash(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)),
        dot(-1.0 + 2.0 * hash(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x),
    u.y
  );
  return 0.5 + 0.5 * n;
}

vec2 warpUV(vec2 uv) {
  float t = u_time * 0.45;
  mat2 dirRot = Rot(radians(42.0));
  vec2 ruv = dirRot * uv;
  float a = 4.2 * ruv.y - sin(ruv.x * 0.9 + ruv.y - t + 1.2);
  a += 0.35 * sin(ruv.x * 1.8 + ruv.y * 0.5 + t * 0.7 + 2.4);
  a = smoothstep(cos(a) * 0.65, sin(a) * 0.65 + 3.0, cos(a - 4.2 * ruv.y) - sin(a - 0.9 * ruv.x));
  a *= 1.35;
  uv = cos(a) * uv + sin(a) * vec2(-uv.y, uv.x);
  return uv;
}

void main() {
  vec2 fragCoord = v_uv * u_resolution;
  vec2 uv = fragCoord / max(u_resolution.xy, vec2(1.0));
  float ratio = u_resolution.x / max(u_resolution.y, 1.0);
  float t = u_time * 0.45;

  vec2 tuv = uv - 0.5;
  float degree = noise(vec2(t * 0.1, tuv.x * tuv.y) + vec2(12.4, -7.1));
  tuv.y *= 1.0 / max(ratio, 0.01);
  tuv *= Rot(radians((degree - 0.5) * 320.0 + 180.0));
  tuv.y *= ratio;

  vec2 uv2 = (fragCoord * 2.0 - u_resolution.xy) / max(u_resolution.x + u_resolution.y, 1.0) * 2.0;
  vec2 warped = warpUV(uv2) * 0.5 + 0.5;
  vec2 blendUV = mix(tuv, warped - 0.5, 0.55);

  vec3 layer1 = mix(u_c0, u_c2, S(-0.35, 0.35, (blendUV * Rot(radians(-5.0))).x));
  vec3 layer2 = mix(u_c3, u_c1, S(-0.35, 0.35, (blendUV * Rot(radians(12.0))).x));
  vec3 col = mix(layer1, layer2, S(0.35, -0.35, blendUV.y));
  col = mix(col, col * col + 0.38 * sqrt(max(col, vec3(0.0))), 0.25);

  // Soft vertical edge fade into canvas
  float vMask = smoothstep(0.0, 0.22, v_uv.y) * (1.0 - smoothstep(0.75, 1.0, v_uv.y));
  gl_FragColor = vec4(col, vMask * 0.85);
}
`;

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}

export function WaveGradientCanvas({ theme, className = '' }: WaveGradientCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false });
    if (!gl) return;

    const compileShader = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vs = compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;

    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, 'u_resolution');
    const uTime = gl.getUniformLocation(program, 'u_time');
    const uC0 = gl.getUniformLocation(program, 'u_c0');
    const uC1 = gl.getUniformLocation(program, 'u_c1');
    const uC2 = gl.getUniformLocation(program, 'u_c2');
    const uC3 = gl.getUniformLocation(program, 'u_c3');

    const palette =
      theme === 'dark'
        ? ['#FF2469', '#2A0817', '#B8184D', '#070306']
        : ['#FF2469', '#FCE7EF', '#FF6B9D', '#FFF7FA'];

    const c0 = hexToRgbTuple(palette[0]);
    const c1 = hexToRgbTuple(palette[1]);
    const c2 = hexToRgbTuple(palette[2]);
    const c3 = hexToRgbTuple(palette[3]);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    resize();
    window.addEventListener('resize', resize);

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let isIntersecting = true;
    let isVisible = typeof document !== 'undefined' ? !document.hidden : true;
    let start = performance.now();
    let pausedAt: number | null = null;

    const drawFrame = (now: number) => {
      const elapsed = reducedMotion ? 1.5 : (now - start) / 1000;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform3f(uC0, c0[0], c0[1], c0[2]);
      gl.uniform3f(uC1, c1[0], c1[1], c1[2]);
      gl.uniform3f(uC2, c2[0], c2[1], c2[2]);
      gl.uniform3f(uC3, c3[0], c3[1], c3[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const tick = (now: number) => {
      if (!isIntersecting || !isVisible || reducedMotion) {
        rafId = 0;
        return;
      }
      drawFrame(now);
      rafId = requestAnimationFrame(tick);
    };

    const syncLoop = () => {
      if (reducedMotion) return;
      const shouldRun = isIntersecting && isVisible;
      if (shouldRun) {
        if (pausedAt !== null) {
          start += performance.now() - pausedAt;
          pausedAt = null;
        }
        if (!rafId) {
          rafId = requestAnimationFrame(tick);
        }
      } else {
        if (pausedAt === null) {
          pausedAt = performance.now();
        }
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      }
    };

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              if (!entry) return;
              isIntersecting = entry.isIntersecting;
              syncLoop();
            },
            { threshold: 0.01 }
          )
        : null;
    observer?.observe(canvas);

    const handleVisibilityChange = () => {
      isVisible = !document.hidden;
      syncLoop();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Paint initial frame immediately and start loop if visible
    drawFrame(performance.now());
    if (!reducedMotion && isVisible) {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [theme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none block w-full h-full ${className}`}
    />
  );
}
