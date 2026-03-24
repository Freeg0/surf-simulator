"use client";

import { useRef, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";

// ─────────────────────────────────────────────────────────────────────────────
// Shaders
// ─────────────────────────────────────────────────────────────────────────────

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uWaveHeight;
  uniform float uWavePeriod;
  uniform float uWaveLength;   // world-space Z extent of each wave packet
  uniform float uWaveSpeed;

  // Per-segment parameters (8 segments):
  //   uSeg[i].x = lateral center X
  //   uSeg[i].y = lateral sigma  (Gaussian half-width)
  //   uSeg[i].z = height scale
  //   uSeg[i].w = period scale
  uniform vec4  uSeg[8];
  uniform float uPhase[8];   // longitudinal phase offset per segment

  varying float vElevation;
  varying vec3  vWorldNormal;
  varying vec3  vWorldPos;
  varying vec2  vUv;

  #define PI      3.14159265358979323846
  #define EPSILON 0.5
  #define N_SEG   8

  // Gaussian lateral envelope — localises the wave in X
  float lateralEnv(float x, float cx, float sigma) {
    float d = (x - cx) / sigma;
    return exp(-0.5 * d * d);
  }

  // Travelling wave packet along Z
  float packet(float z, float t, float phaseOff, float pScale) {
    float period = uWavePeriod * pScale;
    float travel = z - uWaveSpeed * t + phaseOff;
    float p      = fract(travel / period);

    // aw = wave packet length as a fraction of this segment's period.
    // Clamped so the packet never exceeds 90 % of the period (avoids overlap).
    float aw  = clamp(uWaveLength / period, 0.05, 0.90);
    float env = (p < aw) ? sin(PI * p / aw) : 0.0;

    float raw   = sin((p / aw) * PI * 3.0 - PI * 0.5);
    float sharp = sign(raw) * pow(abs(raw), 0.65);   // sharpen crests

    return env * sharp;
  }

  float elevation(vec2 xz) {
    float h = 0.0;
    for (int i = 0; i < N_SEG; i++) {
      float cx      = uSeg[i].x;
      float sigma   = uSeg[i].y;
      float hScale  = uSeg[i].z;
      float pScale  = uSeg[i].w;
      float phase   = uPhase[i];

      // Slow lateral drift so segments don't feel glued in place
      float drift = sin(uTime * 0.05 + float(i) * 1.91) * 2.5;

      float lat = lateralEnv(xz.x, cx + drift, sigma);
      float pkt = packet(xz.y, uTime, phase, pScale);

      h += uWaveHeight * hScale * lat * pkt;
    }
    return h;
  }

  void main() {
    vUv = uv;

    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec2 xz       = worldPos.xz;

    float elev  = elevation(xz);
    worldPos.y += elev;
    vElevation  = elev;
    vWorldPos   = worldPos.xyz;

    // Normal via finite differences in both X and Z
    float hPx = elevation(xz + vec2(EPSILON, 0.0));
    float hMx = elevation(xz - vec2(EPSILON, 0.0));
    float hPz = elevation(xz + vec2(0.0, EPSILON));
    float hMz = elevation(xz - vec2(0.0, EPSILON));

    vec3 tX = normalize(vec3(2.0 * EPSILON, hPx - hMx, 0.0));
    vec3 tZ = normalize(vec3(0.0,           hPz - hMz, 2.0 * EPSILON));
    vWorldNormal = normalize(cross(tZ, tX));

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3  uSunDir;
  uniform vec3  uDeepColor;
  uniform vec3  uShallowColor;
  uniform vec3  uFoamColor;
  uniform float uWaveHeight;
  uniform float uTime;

  varying float vElevation;
  varying vec3  vWorldNormal;
  varying vec3  vWorldPos;
  varying vec2  vUv;

  // ── Value noise (returns -1..1) ────────────────────────────────────────────
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i),            hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0,1.0)), hash(i + vec2(1.0,1.0)), u.x),
      u.y
    ) * 2.0 - 1.0;
  }

  // ── 3-octave fBm ──────────────────────────────────────────────────────────
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    mat2  rot = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 3; i++) {
      v += a * vnoise(p);
      p  = rot * p;
      a *= 0.5;
    }
    return v;
  }

  // ── Ripple normal from fBm gradient (finite differences) ──────────────────
  vec3 rippleNormal(vec2 xz) {
    vec2 uv1 = xz * 0.6  + vec2( 0.04,  0.02) * uTime;
    vec2 uv2 = xz * 0.35 + vec2(-0.03,  0.05) * uTime;
    float e = 0.15;
    float dx = ( fbm(uv1 + vec2(e, 0.0)) - fbm(uv1 - vec2(e, 0.0))
               + fbm(uv2 + vec2(e, 0.0)) - fbm(uv2 - vec2(e, 0.0)) ) * 0.5;
    float dz = ( fbm(uv1 + vec2(0.0, e)) - fbm(uv1 - vec2(0.0, e))
               + fbm(uv2 + vec2(0.0, e)) - fbm(uv2 - vec2(0.0, e)) ) * 0.5;
    return normalize(vec3(-dx, 1.0, -dz));
  }

  // ── Procedural sky (gradient + sun disc) ──────────────────────────────────
  vec3 sampleSky(vec3 dir, vec3 sunDir) {
    float up      = max(dir.y, 0.0);
    vec3  horizon = vec3(0.68, 0.88, 1.00);
    vec3  zenith  = vec3(0.08, 0.32, 0.72);
    vec3  col     = mix(horizon, zenith, pow(up, 0.45));
    float haze    = exp(-up * 8.0);
    col = mix(col, vec3(0.78, 0.90, 1.00), haze * 0.4);
    float cosS  = dot(dir, sunDir);
    float glow  = pow(max(cosS, 0.0), 6.0)    * 0.55;
    float disc  = pow(max(cosS, 0.0), 2048.0) * 6.0;
    col += vec3(1.0, 0.92, 0.70) * (glow + disc);
    return col;
  }

  void main() {
    // ── Normal = geometry large-wave normal blended with fBm ripples ──────────
    vec3 Ngeo = normalize(vWorldNormal);
    vec3 Nrip = rippleNormal(vWorldPos.xz);
    vec3 N    = normalize(vec3(Ngeo.x + Nrip.x * 0.35,
                               Ngeo.y,
                               Ngeo.z + Nrip.z * 0.35));

    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    vec3 R = reflect(-V, N);

    // ── Schlick Fresnel (water F0 ≈ 0.02) ────────────────────────────────────
    float cosV = max(dot(N, V), 0.0);
    float F0   = 0.02;
    float Fr   = F0 + (1.0 - F0) * pow(1.0 - cosV, 5.0);
    Fr = mix(Fr, 1.0, pow(1.0 - cosV, 2.0) * 0.3);

    // ── Sky reflection ────────────────────────────────────────────────────────
    vec3 skyCol = sampleSky(R, L);

    // ── Water body colour ─────────────────────────────────────────────────────
    float depth = clamp(vElevation / max(uWaveHeight, 0.001) * 0.5 + 0.5, 0.0, 1.0);
    vec3  water = mix(uDeepColor, uShallowColor, depth);
    water = water * (0.5 + 0.5 * max(dot(N, L), 0.0));
    water += sampleSky(N, L) * 0.08;

    // Subsurface scattering: backlit crests glow turquoise
    float sss = max(dot(V, -L), 0.0)
              * max(vElevation / max(uWaveHeight, 0.001), 0.0)
              * 0.6;
    water += vec3(0.0, 0.45, 0.35) * sss;

    // ── Fresnel blend: refracted water ↔ reflected sky ───────────────────────
    vec3 color = mix(water, skyCol, clamp(Fr, 0.0, 1.0));

    // ── Sun specular glint ────────────────────────────────────────────────────
    float spec = pow(max(dot(R, L), 0.0), 512.0);
    color += vec3(1.0, 0.96, 0.80) * spec * Fr * 3.5;

    // ── Foam at wave crests ───────────────────────────────────────────────────
    float foam = smoothstep(0.60, 1.0, depth);
    color = mix(color, uFoamColor, foam * 0.55);

    gl_FragColor = vec4(color, 1.0);
  }
`;

// ─────────────────────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────────────────────

export default function Ocean() {
  const meshRef = useRef<THREE.Mesh>(null);

  const { waveHeight, wavePeriod, waveSpeed } = useControls("Ocean Waves", {
    waveHeight: { value: 0.9,  min: 0.05, max: 4.0,  step: 0.05, label: "Wave Height" },
    wavePeriod: { value: 20,   min: 5,    max: 80,   step: 1,    label: "Wave Period"  },
    waveSpeed:  { value: 4.5,  min: 0.5,  max: 20.0, step: 0.1,  label: "Wave Speed"  },
  });

  // Taller waves are physically longer — length scales linearly with height.
  // Ratio ~10 matches typical open-ocean swell proportions.
  const waveLength = waveHeight * 10;

  const uniforms = useMemo(() => {
    const N = 8;
    const seg: THREE.Vector4[] = [];
    const phase: number[] = [];
    for (let i = 0; i < N; i++) {
      seg.push(new THREE.Vector4(
        (Math.random() - 0.5) * 90,
        6  + Math.random() * 16,
        0.4 + Math.random() * 0.6,
        0.7 + Math.random() * 0.7,
      ));
      phase.push(Math.random() * 35);
    }
    return {
      uTime:        { value: 0 },
      uWaveHeight:  { value: waveHeight },
      uWavePeriod:  { value: wavePeriod },
      uWaveLength:  { value: waveLength },
      uWaveSpeed:   { value: waveSpeed },
      uSeg:          { value: seg },
      uPhase:        { value: phase },
      uSunDir:       { value: new THREE.Vector3(0.6, 0.8, 0.4).normalize() },
      uDeepColor:    { value: new THREE.Color("#004e6e") },
      uShallowColor: { value: new THREE.Color("#1a9abf") },
      uFoamColor:    { value: new THREE.Color("#dff4fa") },
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame(({ clock }) => {
    const mat = meshRef.current?.material as THREE.ShaderMaterial | undefined;
    if (!mat) return;
    mat.uniforms.uTime.value        = clock.getElapsedTime();
    mat.uniforms.uWaveHeight.value  = waveHeight;
    mat.uniforms.uWavePeriod.value  = wavePeriod;
    mat.uniforms.uWaveLength.value  = waveLength;
    mat.uniforms.uWaveSpeed.value   = waveSpeed;
  });

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[120, 120, 256, 256]} />
      <shaderMaterial
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}
