precision highp float;

uniform float uTime;
uniform float uShoreZ;
uniform float uWetWidth;
uniform vec3  uSunDir;
uniform vec3  uSunColor;
uniform vec3  uSkyHorizon;
uniform vec3  uCameraPos;

varying vec3 vWorldPos;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  float z = vWorldPos.z;

  // Dry sand with grain
  float grain = noise(vWorldPos.xz * 40.0) * 0.06;
  vec3 drySand = vec3(0.82, 0.73, 0.58) + grain;

  // Wet sand band
  float wetMask = smoothstep(uShoreZ + uWetWidth, uShoreZ + 1.0, z)
                * (1.0 - smoothstep(uShoreZ - 1.0, uShoreZ, z));
  vec3 wetSand = vec3(0.45, 0.38, 0.28);
  vec3 sandColor = mix(drySand, wetSand, wetMask);

  // Wet sand reflections
  if (wetMask > 0.05) {
    vec3 V = normalize(uCameraPos - vWorldPos);
    vec3 R = reflect(-V, vec3(0.0, 1.0, 0.0));
    float skyFactor = max(R.y, 0.0);
    vec3 reflectColor = mix(uSkyHorizon * 0.6, vec3(0.4, 0.5, 0.65), skyFactor);
    float fresnel = pow(1.0 - max(dot(vec3(0.0, 1.0, 0.0), V), 0.0), 4.0);
    sandColor = mix(sandColor, reflectColor, wetMask * fresnel * 0.5);
  }

  // Shore wash
  float washPhase = sin(uTime * 0.6) * 0.5 + 0.5;
  float washZ = uShoreZ - 0.5 + washPhase * 2.0;
  float washMask = exp(-pow(z - washZ, 2.0) / 0.3) * 0.6;
  float washNoise = noise(vWorldPos.xz * 15.0 + uTime * 0.5);
  sandColor = mix(sandColor, vec3(0.88, 0.9, 0.85), washMask * (0.5 + washNoise * 0.5));

  // Lighting
  vec3 N = vec3(0.0, 1.0, 0.0);
  float NdotL = max(dot(N, normalize(uSunDir)), 0.0);
  sandColor *= 0.6 + NdotL * 0.4;

  // Atmospheric fade
  float dist = length(vWorldPos - uCameraPos);
  float fog = 1.0 - exp(-dist * 0.006);
  vec3 fogColor = uSkyHorizon * 0.8;
  sandColor = mix(sandColor, fogColor, fog);

  // Edge fade
  float edgeFade = smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.95, vUv.x);
  sandColor = mix(fogColor, sandColor, edgeFade);

  gl_FragColor = vec4(sandColor, 1.0);
}
