precision highp float;

// ─── Uniforms ────────────────────────────────────────────

uniform float uTime;
uniform vec3  uSunDir;
uniform vec3  uSunColor;
uniform float uSunIntensity;
uniform vec3  uAmbientColor;
uniform float uAmbientIntensity;
uniform vec3  uDeepColor;
uniform vec3  uShallowColor;
uniform vec3  uFoamColor;
uniform vec3  uSkyHorizon;
uniform vec3  uSkyZenith;
uniform vec3  uCameraPos;
uniform float uBreakX;

// ─── Varyings ────────────────────────────────────────────

varying vec3  vWorldPos;
varying vec3  vNormal;
varying float vFoam;
varying float vDepth;
varying vec2  vUv;
varying float vBreakFactor;

// ─── Noise ───────────────────────────────────────────────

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

// ─── Sky ─────────────────────────────────────────────────

vec3 getSkyColor(vec3 dir) {
  float t = max(dir.y, 0.0);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.5, t));
  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
  sky += uSunColor * pow(sunDot, 64.0) * 2.0;
  sky += uSunColor * pow(sunDot, 8.0) * 0.3;
  return sky;
}

// ─── Main ────────────────────────────────────────────────

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 L = normalize(uSunDir);

  // ── Fresnel (Schlick) ──
  float F0 = 0.02;
  float fresnel = F0 + (1.0 - F0) * pow(1.0 - max(dot(N, V), 0.0), 5.0);

  // ── Base water color ──
  float depthBlend = smoothstep(0.5, 6.0, vDepth);
  vec3 waterColor = mix(uShallowColor, uDeepColor, depthBlend);

  // Subsurface scattering — light through the wave face
  vec3 sssDir = normalize(L + N * 0.6);
  float sss = pow(max(dot(V, -sssDir), 0.0), 4.0) * vBreakFactor * 0.8;
  vec3 sssColor = vec3(0.05, 0.25, 0.2) * sss;

  // Lip translucency
  float lipTranslucency = vBreakFactor * max(N.y, 0.0) * 0.4;
  waterColor += vec3(0.0, 0.12, 0.08) * lipTranslucency;

  // ── Reflection ──
  vec3 R = reflect(-V, N);
  vec3 reflectColor = getSkyColor(R);

  // ── Specular (Blinn-Phong) ──
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 256.0);
  vec3 specular = uSunColor * spec * uSunIntensity * 0.8;
  // Broad sun path on water
  float specWide = pow(max(dot(N, H), 0.0), 16.0);
  specular += uSunColor * specWide * uSunIntensity * 0.08;

  // ── Diffuse ──
  float NdotL = max(dot(N, L), 0.0);
  vec3 diffuse = waterColor * (
    uAmbientColor * uAmbientIntensity +
    uSunColor * uSunIntensity * NdotL * 0.3
  );

  // ── Combine ──
  vec3 color = mix(diffuse + sssColor, reflectColor, fresnel) + specular;

  // ── Foam overlay ──
  if (vFoam > 0.01) {
    // Multi-scale foam texture with advection
    // Coarse: gives overall foam shape and streaky patterns
    vec2 advectUV = vWorldPos.xz + vec2(uTime * 0.12, uTime * 0.06);
    float foamTex = fbm(advectUV * 2.0);

    // Fine: aeration texture — small bubble clusters
    vec2 fineUV = vWorldPos.xz * 7.0 - vec2(uTime * 0.15, uTime * 0.08);
    float foamFine = fbm(fineUV);

    // Streaky: elongated foam lines (more stretched in wave direction)
    vec2 streakUV = vec2(vWorldPos.x * 0.4, vWorldPos.z * 1.5) + vec2(uTime * 0.06, uTime * 0.1);
    float foamStreaks = noise2D(streakUV);

    // Combine textures with foam intensity
    float foamPattern = mix(foamTex, foamFine, 0.25) * 0.7 + foamStreaks * 0.3;

    // Foam color varies with density: aerated white at center, bluer at edges
    vec3 thickFoam = uFoamColor + vec3(0.04) * foamPattern;
    vec3 thinFoam = mix(uFoamColor * 0.7, vec3(0.6, 0.7, 0.68), 0.3);
    vec3 aeratedFoam = mix(thinFoam, thickFoam, vFoam);

    // Foam catches light (half-Lambert for softer shading)
    float foamDiffuse = dot(vec3(0.0, 1.0, 0.0), L) * 0.4 + 0.6;
    aeratedFoam *= foamDiffuse;

    // Foam alpha: sharp at the breaking crest, irregular elsewhere
    float foamAlpha = vFoam * (0.5 + foamPattern * 0.5);
    // Stronger in the active breaking zone (near uBreakX)
    float breakProximity = exp(-pow(vWorldPos.x - uBreakX, 2.0) / 150.0);
    foamAlpha = mix(foamAlpha, vFoam * 0.9, breakProximity * vBreakFactor);
    foamAlpha = smoothstep(0.08, 0.5, foamAlpha);

    color = mix(color, aeratedFoam, foamAlpha);
  }

  // ── Atmospheric fog / haze ──
  float dist = length(vWorldPos - uCameraPos);
  float fogFactor = 1.0 - exp(-dist * 0.004);
  vec3 fogColor = mix(uSkyHorizon, uSkyZenith * 0.7, 0.3);
  color = mix(color, fogColor, fogFactor);

  // ── Tone mapping (Reinhard) ──
  color = color / (color + vec3(1.0));

  // Warm golden hour tint
  color *= vec3(1.02, 1.0, 0.97);

  gl_FragColor = vec4(color, 1.0);
}
