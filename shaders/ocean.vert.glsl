precision highp float;

// ─── Uniforms ────────────────────────────────────────────

uniform float uTime;
uniform float uBreakX;       // current peel X position
uniform float uBreakActive;  // 0 or 1, is a wave currently breaking
uniform float uSetIntensity; // wave set amplitude multiplier

// Wave parameters packed as vec4s:
//   uWaveA[i] = (dirX, dirZ, amplitude, wavelength)
//   uWaveB[i] = (steepness, speed, 0, 0)
uniform vec4 uWaveA[6];
uniform vec4 uWaveB[6];

// Bathymetry
uniform float uShoreZ;
uniform float uDepthSlope;
uniform float uBarZ;
uniform float uBarWidth;
uniform float uBarHeight;

// Breaking zone
uniform float uBreakZMin;
uniform float uBreakZMax;
uniform float uBreakSteepBoost;

// Surfer interaction — board contact point and motion
uniform vec3  uSurferPos;      // surfer world position
uniform float uSurferSpeed;    // surfer speed (for wake intensity)
uniform float uSurferTurnRate; // turn sharpness (for rail spray)

// ─── Varyings ────────────────────────────────────────────

varying vec3  vWorldPos;
varying vec3  vNormal;
varying float vFoam;
varying float vDepth;
varying vec2  vUv;
varying float vBreakFactor;

// ─── Utilities ───────────────────────────────────────────

float smoothstep01(float edge0, float edge1, float x) {
  float t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise2D(p);
    p *= 2.0;
    a *= 0.5;
  }
  return v;
}

// ─── Bathymetry ──────────────────────────────────────────

float getDepth(float z) {
  float baseDepth = uDepthSlope * (uShoreZ - z);
  float barFactor = exp(-((z - uBarZ) * (z - uBarZ)) / (2.0 * uBarWidth * uBarWidth));
  float sandbar = uBarHeight * barFactor;
  return max(0.05, baseDepth - sandbar);
}

float shoalFactor(float depth) {
  float deepRef = 8.0;
  return pow(deepRef / max(depth, 0.3), 0.25);
}

// ─── Main ────────────────────────────────────────────────

void main() {
  vec3 pos = position;
  vUv = uv;

  float depth = getDepth(pos.z);
  float shoal = shoalFactor(depth);
  vDepth = depth;

  // ── Breaking zone factor ──
  // Z-based: strongest over the sandbar
  float breakZoneFactor =
    smoothstep01(uBreakZMin - 4.0, uBreakZMin, pos.z) *
    (1.0 - smoothstep01(uBreakZMax - 2.0, uBreakZMax, pos.z));

  // X-based: where the break has reached laterally
  float peelFactor = uBreakActive *
    smoothstep01(uBreakX - 18.0, uBreakX - 4.0, pos.x) *
    (1.0 - smoothstep01(uBreakX + 22.0, uBreakX + 38.0, pos.x));

  float breakFactor = breakZoneFactor * peelFactor * uSetIntensity;
  vBreakFactor = breakFactor;

  // ── Gerstner wave accumulation ──
  vec3 displacement = vec3(0.0);
  vec3 normal = vec3(0.0);

  for (int i = 0; i < 6; i++) {
    vec2 dir = normalize(uWaveA[i].xy);
    float amp = uWaveA[i].z * shoal * (1.0 + breakFactor * 0.6);
    float wl  = uWaveA[i].w;
    float steep = min(uWaveB[i].x + breakFactor * uBreakSteepBoost, 0.92);
    float spd   = uWaveB[i].y;

    float k = 6.28318 / wl;
    float phase = k * dot(dir, pos.xz) - spd * uTime;
    float s = sin(phase);
    float c = cos(phase);

    displacement.x -= steep * amp * dir.x * c;
    displacement.y += amp * s;
    displacement.z -= steep * amp * dir.y * c;

    float wa = k * amp;
    normal.x -= dir.x * wa * c;
    normal.y -= steep * wa * s;
    normal.z -= dir.y * wa * c;
  }

  normal.y = 1.0 + normal.y;
  normal = normalize(normal);

  // ── Breaking deformation: crest pitching forward ──
  if (breakFactor > 0.1) {
    float crestProximity = smoothstep01(0.3, 0.9, (displacement.y + 2.0) / 4.0);
    float forwardPush = breakFactor * crestProximity * 1.8;
    displacement.z += forwardPush;
    displacement.y += breakFactor * crestProximity * 0.4;
  }

  // Shore dampening — flatten waves very close to beach
  float shoreDamp = 1.0 - smoothstep01(uShoreZ - 3.0, uShoreZ, pos.z);
  displacement *= shoreDamp;

  // Apply displacement
  vec3 worldPos = pos + displacement;
  vWorldPos = worldPos;
  vNormal = normal;

  // ─── Foam calculation ──────────────────────────────
  //
  // Foam is computed from multiple physical zones rather than
  // a single scrolling mask. Each zone represents a different
  // part of the breaking process.

  float surfaceSteepness = 1.0 - normal.y;

  // 1) Crest feathering — slight foam at the very top of steep swells
  float featherFoam = smoothstep01(0.45, 0.8, surfaceSteepness) * 0.25;

  // 2) Active breaking crest — intense foam at the lip
  //    Spatially tied to the peel position and sandbar Z
  float crestDist = abs(pos.x - uBreakX);
  float crestFoam = breakFactor
    * smoothstep01(0.15, 0.4, surfaceSteepness)
    * exp(-crestDist * crestDist / 200.0)  // Gaussian falloff from break point
    * 0.95;

  // 3) Impact zone / collapse — where the lip has landed
  //    This zone trails behind the break point
  float impactX = smoothstep01(uBreakX - 30.0, uBreakX - 8.0, pos.x)
    * (1.0 - smoothstep01(uBreakX - 3.0, uBreakX + 2.0, pos.x));
  float impactZ = smoothstep01(uBarZ - 1.0, uBarZ + 2.0, pos.z)
    * (1.0 - smoothstep01(uBarZ + 4.0, uBarZ + 7.0, pos.z));
  float impactFoam = impactX * impactZ * uBreakActive * uSetIntensity;

  // Turbulence texture for impact zone — advects with water motion
  float turbulence = fbm(
    pos.xz * 0.6 + vec2(uTime * 0.4 + pos.x * 0.1, uTime * 0.15)
  );
  float turbDetail = fbm(
    pos.xz * 2.5 - vec2(uTime * 0.2, uTime * 0.1)
  );
  impactFoam *= (0.55 + turbulence * 0.45);

  // 4) Trailing whitewater — expands shoreward from the collapse zone
  float trailZ = smoothstep01(uBarZ + 2.0, uBarZ + 4.0, pos.z)
    * (1.0 - smoothstep01(uShoreZ - 4.0, uShoreZ - 1.0, pos.z));
  float trailX = smoothstep01(uBreakX - 50.0, uBreakX - 15.0, pos.x)
    * (1.0 - smoothstep01(uBreakX - 3.0, uBreakX + 5.0, pos.x));
  float trailFoam = trailX * trailZ * uBreakActive * uSetIntensity * 0.5;
  // Streaky foam lines — stretched along wave direction
  float streaks = noise2D(vec2(pos.x * 0.15, pos.z * 0.6) + vec2(uTime * 0.08, uTime * 0.2));
  trailFoam *= (0.4 + streaks * 0.6);

  // 5) Residual foam patches — linger after the main break passes
  float residualAge = max(0.0, pos.x - (uBreakX - 60.0)) / 60.0; // 0–1, older farther left
  float residualDecay = exp(-residualAge * 2.5); // exponential fade
  float residualFoam = breakZoneFactor * uBreakActive * uSetIntensity
    * residualDecay
    * smoothstep01(uBreakX - 70.0, uBreakX - 35.0, pos.x)
    * (1.0 - smoothstep01(uBreakX - 10.0, uBreakX - 3.0, pos.x))
    * 0.3;
  // Irregular patches via noise
  float patchNoise = fbm(pos.xz * 0.3 + vec2(uTime * 0.03, 0.0));
  residualFoam *= step(0.35, patchNoise);

  // 6) Shore wash foam
  float shoreWash = smoothstep01(uShoreZ - 5.0, uShoreZ - 1.0, pos.z)
    * (0.3 + 0.3 * sin(uTime * 0.5 + pos.x * 0.3));

  // 7) Surfer interaction foam — wake and rail spray
  float surferDist = length(worldPos.xz - uSurferPos.xz);
  // Tail wake: thin trail behind the surfer
  // Direction of wake extends behind the surfer (roughly -X in the wave frame)
  vec2 toSurfer = worldPos.xz - uSurferPos.xz;
  float behindFactor = smoothstep01(-3.0, -0.5, toSurfer.x); // behind the surfer
  float wakeWidth = 0.8 + uSurferSpeed * 0.3;
  float wakeFoam = exp(-toSurfer.y * toSurfer.y / (wakeWidth * wakeWidth))
    * behindFactor
    * smoothstep01(0.0, 6.0, -toSurfer.x)  // trail length
    * exp(toSurfer.x / 4.0)                  // fade with distance behind
    * uSurferSpeed * 0.12;
  // Rail spray: intensified during turns
  float railSpray = exp(-surferDist * surferDist / 2.0)
    * uSurferTurnRate * 0.15;

  // ── Combine all foam zones ──
  vFoam = clamp(
    featherFoam +
    crestFoam +
    impactFoam * 0.85 +
    trailFoam +
    residualFoam +
    shoreWash +
    turbDetail * breakFactor * 0.15 +
    wakeFoam + railSpray,
    0.0, 1.0
  );

  gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
}
