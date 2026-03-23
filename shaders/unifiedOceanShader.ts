// ─────────────────────────────────────────────────────────────────────────────
// shaders/unifiedOceanShader.ts
//
// Single shader for the entire ocean surface — from open-sea Gerstner swell
// to breaking wave to post-break foam wash.
//
// How it works
// ─────────────
// Both meshes (background ocean + high-res break-zone strip) are horizontal
// planes (rotated –π/2 around X). Each vertex has a "rest" world position
// (worldX = position.x, worldZ = –position.y + uMeshCenterZ).
//
// In the break zone (worldZ ∈ [ZONE_Z_MIN, ZONE_Z_MAX]):
//   • worldZ is mapped linearly to v ∈ [0,1] — the wave cross-section param
//     (0 = offshore trough, 1 = pitching lip toward shore)
//   • worldX gives u ∈ [0,1] — along-shore position
//   • computeBreakPhase(u, t) → bp ∈ [0,1]
//   • The vertex morphs from its Gerstner position toward the breaking-wave
//     profile position as bp × edgeBlend × xBlend (morphFactor) increases
//
// Outside the break zone — pure Gerstner waves.
//
// Coordinate convention (world space):
//   X = along shore  (+X = right)
//   Y = up
//   Z = toward shore / camera  (+Z = shore)
// ─────────────────────────────────────────────────────────────────────────────

// Constants mirrored in waveUtils.ts and used by SurferController
export const WAVE_WIDTH    = 24.0   // world units along shore
export const WAVE_HEIGHT   = 4.6    // world units, crest above sea level
export const WAVE_CENTER_Z = -2.8   // world Z of the break axis
export const WAVE_CYCLE    = 14.0   // seconds per full wave cycle
export const WAVE_PEEL     = 6.5    // seconds for peel to cross WAVE_WIDTH

// Wave zone extent on the horizontal plane (world Z at rest)
// v=0 maps to ZONE_Z_MIN (offshore trough), v=1 maps to ZONE_Z_MAX (lip base)
export const WAVE_ZONE_Z_MIN = -5.5
export const WAVE_ZONE_Z_MAX =  2.0

// ─────────────────────────────────────────────────────────────────────────────
// Vertex shader
// ─────────────────────────────────────────────────────────────────────────────
export const unifiedOceanVert = /* glsl */ `
  precision highp float;

  #define NUM_WAVES 6
  #define PI        3.14159265358979
  #define G         9.81

  #define ZONE_Z_MIN -5.5
  #define ZONE_Z_MAX  2.0

  uniform float uTime;
  uniform float uMeshCenterZ;   // world Z offset from mesh.position (baked in)
  uniform float uAmpScale;
  uniform float uPeriodScale;
  uniform float uWaveWidth;     // WAVE_WIDTH
  uniform float uWaveHeight;    // WAVE_HEIGHT
  uniform float uWaveCenterZ;   // WAVE_CENTER_Z
  uniform float uCycleTime;     // WAVE_CYCLE
  uniform float uPeelTime;      // WAVE_PEEL

  varying vec3  vWorldPos;
  varying vec3  vWorldNormal;
  varying vec2  vUv;
  varying float vBreakPhase;    // 0–1 break intensity at this vertex's (u,t)
  varying float vFaceV;         // 0–1 position on wave cross-section
  varying float vMorphFactor;   // how strongly Gerstner is replaced by wave profile

  // ── Gerstner wave parameters ──────────────────────────────────────────────
  const float wAmp[NUM_WAVES] = float[](1.1,  0.65, 0.35, 0.18, 0.09, 0.04);
  const float wLen[NUM_WAVES] = float[](48.0, 26.0, 14.0, 8.5,  4.5,  2.2);
  const float wQ[NUM_WAVES]   = float[](0.65, 0.55, 0.50, 0.42, 0.35, 0.30);
  const float wSpd[NUM_WAVES] = float[](1.00, 1.08, 1.18, 1.30, 1.45, 1.65);
  const vec2  wDir[NUM_WAVES] = vec2[](
    vec2( 0.20,  0.98),
    vec2(-0.18,  0.98),
    vec2( 0.42,  0.91),
    vec2(-0.38,  0.92),
    vec2( 0.65,  0.76),
    vec2(-0.55,  0.84)
  );

  // ── Noise utilities ───────────────────────────────────────────────────────
  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i),              hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0,1.0)), hash21(i + vec2(1.0,1.0)), f.x),
      f.y
    );
  }

  float waveGroupEnvelope(vec2 xz, float t) {
    vec2 uv1 = xz * 0.016 + vec2(t * 0.011,  t * 0.007);
    vec2 uv2 = xz * 0.038 - vec2(t * 0.006,  t * 0.014);
    float n  = valueNoise(uv1) * 0.65 + valueNoise(uv2) * 0.35;
    return 0.22 + n * 1.23;
  }

  vec3 gerstnerWave(vec2 worldXZ, int i, float t, float phaseOffset,
                    inout vec3 tangent, inout vec3 binormal) {
    float amp   = wAmp[i] * uAmpScale;
    float k     = 2.0 * PI / (wLen[i] * uPeriodScale);
    float omega = sqrt(G * k);
    float phi   = k * dot(wDir[i], worldXZ) - omega * wSpd[i] * t + phaseOffset;
    float sinP  = sin(phi);
    float cosP  = cos(phi);
    float Q     = wQ[i] / (float(NUM_WAVES) * k * amp);

    tangent += vec3(
      -Q * amp * wDir[i].x * wDir[i].x * k * sinP,
       Q * amp * wDir[i].x * k * cosP,
      -Q * amp * wDir[i].x * wDir[i].y * k * sinP
    );
    binormal += vec3(
      -Q * amp * wDir[i].x * wDir[i].y * k * sinP,
       Q * amp * wDir[i].y * k * cosP,
      -Q * amp * wDir[i].y * wDir[i].y * k * sinP
    );

    return vec3(
      Q  * amp * wDir[i].x * cosP,
      amp * sinP,
      Q  * amp * wDir[i].y * cosP
    );
  }

  // ── Breaking wave profile functions ───────────────────────────────────────
  // (must stay in sync with waveUtils.ts)

  float computeBreakPhase(float u, float t) {
    float localT = mod(t, uCycleTime);
    float tBreak = 2.0 + (1.0 - u) * uPeelTime;
    float tEnd   = tBreak + 2.4;
    float rise   = smoothstep(tBreak - 0.4, tBreak + 0.3, localT);
    float decay  = 1.0 - smoothstep(tEnd, tEnd + 0.8, localT);
    return rise * decay;
  }

  float profileY(float v, float bp, float wH) {
    if (v < 0.14) {
      float t = v / 0.14;
      return -0.38 * wH + t * t * 0.38 * wH;
    }
    if (v < 0.50) {
      float t = (v - 0.14) / 0.36;
      return t * t * 0.62 * wH;
    }
    if (v < 0.76) {
      float t = (v - 0.50) / 0.26;
      return 0.62 * wH + t * 0.38 * wH;
    }
    if (v < 0.88) {
      float t = (v - 0.76) / 0.12;
      return wH * (1.0 + 0.04 * sin(t * PI));
    }
    float t = (v - 0.88) / 0.12;
    return wH - t * t * 0.40 * wH * bp;
  }

  float profileZ(float v, float bp, float wH) {
    if (v < 0.14) {
      float t = v / 0.14;
      return -0.32 * wH * (1.0 - t);
    }
    if (v < 0.50) {
      float t = (v - 0.14) / 0.36;
      return t * 0.08 * wH * bp;
    }
    if (v < 0.76) {
      float t = (v - 0.50) / 0.26;
      return -sin(t * PI) * 0.38 * wH * bp;
    }
    if (v < 0.88) {
      float t = (v - 0.76) / 0.12;
      return -0.08 * wH * bp * (1.0 - t);
    }
    float t = (v - 0.88) / 0.12;
    return t * t * 1.6 * wH * bp;
  }

  vec3 waveWorldPos(float u, float v, float bp) {
    float wH = uWaveHeight * mix(0.82, 1.0, smoothstep(0.0, 0.6, bp));
    float lateralTaper = 1.0 - 0.25 * (1.0 - u) * (1.0 - u);
    wH *= lateralTaper;
    return vec3(
      (u - 0.5) * uWaveWidth,
      profileY(v, bp, wH),
      uWaveCenterZ + profileZ(v, bp, wH)
    );
  }

  void main() {
    // ─── Decode world position from horizontal plane ───────────────────────
    // Horizontal plane: rotation(–π/2, X) → local(x,y,0) → world(x, 0, –y)
    // Plus mesh position offset stored in uMeshCenterZ.
    float worldX  = position.x;
    float worldZ  = -position.y + uMeshCenterZ;
    vec2  worldXZ = vec2(worldX, worldZ);

    // ─── Gerstner ocean swell ─────────────────────────────────────────────
    float groupEnv = waveGroupEnvelope(worldXZ, uTime);
    vec3 tangent   = vec3(1.0, 0.0, 0.0);
    vec3 binormal  = vec3(0.0, 0.0, 1.0);
    vec3 gDisp     = vec3(0.0);
    for (int i = 0; i < NUM_WAVES; i++) {
      float phaseOff = valueNoise(worldXZ * 0.022 + float(i) * 1.73 + uTime * 0.018) * 3.8;
      gDisp += gerstnerWave(worldXZ, i, uTime, phaseOff, tangent, binormal);
    }
    gDisp    *= groupEnv;
    tangent   = vec3(1.0,0.0,0.0) + (tangent  - vec3(1.0,0.0,0.0)) * groupEnv;
    binormal  = vec3(0.0,0.0,1.0) + (binormal - vec3(0.0,0.0,1.0)) * groupEnv;

    vec3 gerstnerPos    = vec3(worldX + gDisp.x, gDisp.y, worldZ + gDisp.z);
    vec3 gerstnerNormal = normalize(cross(binormal, tangent));

    // ─── Wave break zone ──────────────────────────────────────────────────
    float zoneT = (worldZ - ZONE_Z_MIN) / (ZONE_Z_MAX - ZONE_Z_MIN);
    float v     = clamp(zoneT, 0.0, 1.0);
    float u     = clamp(worldX / uWaveWidth + 0.5, 0.01, 0.99);

    float bp           = 0.0;
    float morphFactor  = 0.0;
    vec3  finalPos     = gerstnerPos;
    vec3  finalNormal  = gerstnerNormal;

    // Only compute breaking-wave math for vertices inside (or near) the zone
    if (zoneT >= -0.08 && zoneT <= 1.08) {
      bp = computeBreakPhase(u, uTime);

      if (bp > 0.001) {
        // Target position on the breaking wave face
        vec3 breakPos = waveWorldPos(u, v, bp);

        // Normal via finite differences on the wave surface
        float eps  = 0.012;
        float uE   = clamp(u + eps, 0.01, 0.99);
        float vE   = clamp(v + eps, 0.0, 1.0);
        float bpE  = computeBreakPhase(uE, uTime);
        vec3  pu   = waveWorldPos(uE, v, bpE);
        vec3  pv   = waveWorldPos(u, vE, bp);
        vec3  T    = (pu - breakPos) / eps;
        vec3  B    = (pv - breakPos) / eps;
        vec3  breakNormal = normalize(cross(T, B));
        if (breakNormal.z < 0.0) breakNormal = -breakNormal;

        // Smooth blend at zone edges and wave X-extent
        float edgeBlend = smoothstep(0.0, 0.10, zoneT) * smoothstep(1.0, 0.90, zoneT);
        float xBlend    = smoothstep(0.0, 1.5, uWaveWidth * 0.5 - abs(worldX));
        morphFactor     = bp * edgeBlend * xBlend;

        finalPos    = mix(gerstnerPos, breakPos,    morphFactor);
        finalNormal = mix(gerstnerNormal, breakNormal, morphFactor);
      }
    }

    vWorldPos    = finalPos;
    vWorldNormal = finalNormal;
    vBreakPhase  = bp;
    vFaceV       = v;
    vMorphFactor = morphFactor;
    // UV: use wave parametric coords (u,v) in wave zone, mesh UV elsewhere
    vUv          = mix(uv, vec2(u, v), step(0.5, morphFactor));

    // World-space positions computed directly → use viewMatrix, not modelViewMatrix
    gl_Position = projectionMatrix * viewMatrix * vec4(finalPos, 1.0);
  }
`

// ─────────────────────────────────────────────────────────────────────────────
// Fragment shader
// ─────────────────────────────────────────────────────────────────────────────
export const unifiedOceanFrag = /* glsl */ `
  precision highp float;

  #define PI 3.14159265358979

  uniform float uTime;
  uniform float uCycleTime;
  uniform float uWaveWidth;
  uniform float uWaveCenterZ;
  uniform vec3  uSunDir;
  uniform vec3  uSunColor;
  uniform vec3  uCamPos;

  varying vec3  vWorldPos;
  varying vec3  vWorldNormal;
  varying vec2  vUv;
  varying float vBreakPhase;
  varying float vFaceV;
  varying float vMorphFactor;

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i),              hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0,1.0)), hash21(i + vec2(1.0,1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float NdotV = max(0.0, dot(N, V));
    float NdotL = max(0.0, dot(N, L));

    // ─── Shared: Fresnel + sky reflection + specular ──────────────────────
    float fresnel  = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);
    vec3  R        = reflect(-V, N);
    float skyBlend = smoothstep(-0.15, 0.6, R.y);
    vec3  skyHorizon = vec3(0.78, 0.38, 0.08);
    vec3  skyZenith  = vec3(0.06, 0.11, 0.32);
    vec3  skyColor   = mix(skyHorizon, skyZenith, skyBlend);

    // ─── Ocean surface color ──────────────────────────────────────────────
    float shoreProx = smoothstep(-40.0, 0.0, vWorldPos.z);
    vec3  deepWater = mix(vec3(0.01, 0.03, 0.14), vec3(0.03, 0.14, 0.20), shoreProx);
    float spec0     = pow(max(0.0, dot(N, H)), 200.0) * 4.5;

    // Ocean Gerstner crest foam
    float slope    = length(vec2(N.x, N.z));
    float h01      = (vWorldPos.y + 0.3) / 1.6;
    float foamMask = smoothstep(0.35, 0.75, slope + h01 * 0.4);
    vec2  foamUV0  = vWorldPos.xz * 0.4 + vec2(uTime * 0.04, uTime * 0.03);
    float foamN0   = valueNoise(foamUV0) * 0.55
                   + valueNoise(foamUV0 * 2.1 + 3.7) * 0.30
                   + valueNoise(foamUV0 * 4.3 - 1.2) * 0.15;
    float oceanFoam = smoothstep(0.28, 0.68, foamMask + foamN0 * 0.35 - 0.15);

    vec3 oceanColor = mix(deepWater, skyColor, fresnel * 0.85);
    oceanColor     += uSunColor * spec0;
    oceanColor      = mix(oceanColor, vec3(0.88, 0.93, 1.0), oceanFoam * 0.75);

    // ─── Wave face color ──────────────────────────────────────────────────
    float fv = vFaceV;

    // Water colour gradient along the cross-section (trough → lip)
    vec3 deepCol = vec3(0.02, 0.06, 0.18);
    vec3 faceCol = vec3(0.06, 0.28, 0.22);
    vec3 thinCol = vec3(0.28, 0.70, 0.42);
    vec3 lipCol  = vec3(0.50, 0.90, 0.60);
    vec3 waveBase = mix(deepCol, faceCol, smoothstep(0.10, 0.55, fv));
    waveBase      = mix(waveBase, thinCol, smoothstep(0.55, 0.85, fv));
    waveBase      = mix(waveBase, lipCol,  smoothstep(0.85, 1.00, fv) * vBreakPhase);

    // Sub-surface scattering through the thin lip / upper face
    float sssMask = smoothstep(0.45, 1.0, fv) * vBreakPhase * 0.6;
    float sssWrap = max(0.0, dot(L, -N) * 0.5 + 0.5);
    vec3  sssCol  = uSunColor * vec3(0.8, 1.0, 0.6) * sssWrap * sssMask;

    float spec1   = pow(max(0.0, dot(N, H)), 180.0) * 5.0;
    vec3  waveCol = mix(waveBase, skyColor, fresnel * 0.55);
    waveCol      += sssCol + uSunColor * spec1;
    waveCol      *= 0.5 + NdotL * 0.6;

    // Wave face foam (lip / impact / trailing streaks)
    vec2  foamUV1    = vWorldPos.xz * 0.55 + vec2(uTime * 0.06, -uTime * 0.08);
    float wfn        = valueNoise(foamUV1) * 0.6 + valueNoise(foamUV1 * 2.4 + 1.7) * 0.4;
    float lipFoam    = smoothstep(0.80, 1.00, fv) * vBreakPhase;
    float impactFoam = smoothstep(0.58, 0.80, fv) * (1.0 - smoothstep(0.80, 1.00, fv))
                     * vBreakPhase * (wfn * 0.7 + 0.3);
    vec2  streakUV   = vec2(vUv.x * 8.0, vUv.y * 3.0 - uTime * 0.15);
    float streakN    = valueNoise(streakUV) * 0.7 + valueNoise(streakUV * 3.0) * 0.3;
    float trailFoam  = smoothstep(0.4, 0.7, fv) * vBreakPhase
                     * smoothstep(0.55, 0.80, streakN) * 0.65;
    float waveFoam   = clamp(lipFoam * 0.9 + impactFoam + trailFoam, 0.0, 1.0);
    waveCol          = mix(waveCol, vec3(0.92, 0.96, 1.0), waveFoam);

    // ─── Post-break whitewater wash on ocean surface ──────────────────────
    // Appears from ~t=9s (peak has collapsed) to cycle end, spreading shoreward.
    float cycleT     = mod(uTime, uCycleTime);
    float washStart  = 9.0;
    float washStrength = smoothstep(washStart, washStart + 1.5, cycleT)
                       * (1.0 - smoothstep(uCycleTime - 1.5, uCycleTime, cycleT));
    float washZone   = smoothstep(-1.0, 1.0, vWorldPos.z)
                     * (1.0 - smoothstep(4.0, 7.0, vWorldPos.z));
    float washXBlend = smoothstep(0.0, 2.0, uWaveWidth * 0.5 - abs(vWorldPos.x));
    float washAdvance = cycleT * 0.18; // wash front advances shoreward
    vec2  washUV     = vec2(vWorldPos.x * 0.3, vWorldPos.z * 0.4 - washAdvance);
    float washN      = valueNoise(washUV) * 0.6 + valueNoise(washUV * 2.5 + 3.1) * 0.4;
    float wash       = smoothstep(0.38, 0.62, washN)
                     * washStrength * washZone * washXBlend;

    // ─── Combine ──────────────────────────────────────────────────────────
    vec3 color = mix(oceanColor, waveCol, vMorphFactor);
    // Post-break wash sits on the ocean surface (low morphFactor area)
    color = mix(color, vec3(0.88, 0.93, 1.0), wash * (1.0 - vMorphFactor * 0.7) * 0.85);

    // Atmospheric horizon haze
    float fogT  = smoothstep(-8.0, -38.0, vWorldPos.z);
    vec3  fogCol = mix(vec3(0.82, 0.62, 0.38), vec3(0.65, 0.72, 0.88), 0.4);
    color = mix(color, fogCol, fogT * 0.55);

    // Alpha: mostly opaque; wave lip feathers out slightly
    float alpha = 1.0;
    if (vMorphFactor > 0.5) {
      float lipAlpha = 1.0 - smoothstep(0.96, 1.0, fv) * (1.0 - vBreakPhase * 0.5);
      float fadeIn   = smoothstep(1.0, 2.5, cycleT);
      float fadeOut  = 1.0 - smoothstep(uCycleTime - 2.5, uCycleTime - 0.5, cycleT);
      alpha = mix(1.0, lipAlpha * fadeIn * fadeOut, (vMorphFactor - 0.5) * 2.0);
    }

    gl_FragColor = vec4(color, alpha);
  }
`
