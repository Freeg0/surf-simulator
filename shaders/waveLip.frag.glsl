precision highp float;

uniform vec3  uSunDir;
uniform vec3  uSunColor;
uniform float uSunIntensity;
uniform vec3  uAmbientColor;
uniform vec3  uSkyHorizon;
uniform vec3  uCameraPos;

varying vec3  vWorldPos;
varying vec3  vNormal;
varying float vCurl;
varying float vTip;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 L = normalize(uSunDir);

  // Base color: translucent green at tip, whiter at base
  vec3 lipColor = mix(
    vec3(0.02, 0.18, 0.15),
    vec3(0.7, 0.75, 0.72),
    vTip * 0.3 + (1.0 - vCurl) * 0.5
  );

  // Subsurface — light through the thin lip
  vec3 sssDir = normalize(L + N * 0.5);
  float sss = pow(max(dot(V, -sssDir), 0.0), 3.0) * vCurl;
  vec3 sssColor = vec3(0.05, 0.3, 0.22) * sss * 1.5;

  // Lighting
  float NdotL = max(dot(N, L), 0.0);
  vec3 diffuse = lipColor * (uAmbientColor * 0.5 + uSunColor * NdotL * uSunIntensity * 0.5);

  // Fresnel rim
  float rim = 1.0 - max(dot(N, V), 0.0);
  rim = pow(rim, 3.0) * 0.4;
  vec3 rimColor = mix(uSkyHorizon, vec3(0.1, 0.3, 0.25), 0.5) * rim;

  vec3 color = diffuse + sssColor + rimColor;

  // Foam at impact zone
  float foamMask = smoothstep(0.7, 1.0, vTip) * vCurl * 0.6;
  color = mix(color, vec3(0.85, 0.88, 0.82), foamMask);

  // Atmospheric fog
  float dist = length(vWorldPos - uCameraPos);
  float fog = 1.0 - exp(-dist * 0.004);
  vec3 fogColor = mix(uSkyHorizon, vec3(0.5, 0.55, 0.65), 0.3);
  color = mix(color, fogColor, fog);

  // Tone mapping
  color = color / (color + vec3(1.0));

  // Alpha: feathered fade at tip
  float alpha = smoothstep(0.0, 0.15, vCurl) * (1.0 - vTip * vTip * 0.4);

  gl_FragColor = vec4(color, alpha);
}
