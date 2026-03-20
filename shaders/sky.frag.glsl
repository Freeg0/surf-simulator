precision highp float;

uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uSunDir;
uniform vec3 uSunColor;

varying vec3 vWorldDir;

void main() {
  vec3 dir = normalize(vWorldDir);
  float elevation = max(dir.y, 0.0);

  // Sky gradient: horizon → zenith
  vec3 sky = mix(uHorizon, uZenith, smoothstep(0.0, 0.45, elevation));

  // Sun: disc + glow + wide haze
  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
  sky += uSunColor * pow(sunDot, 200.0) * 3.0;
  sky += uSunColor * pow(sunDot, 20.0) * 0.5;
  sky += uSunColor * pow(sunDot, 4.0) * 0.15;

  // Below horizon: dark ground tone
  if (dir.y < 0.0) {
    vec3 groundColor = uHorizon * 0.3;
    float belowBlend = smoothstep(0.0, -0.15, dir.y);
    sky = mix(sky, groundColor, belowBlend);
  }

  // Warm tint near horizon
  float horizonGlow = exp(-abs(dir.y) * 8.0);
  sky += uSunColor * horizonGlow * 0.08;

  // Tone mapping
  sky = sky / (sky + vec3(1.0));

  gl_FragColor = vec4(sky, 1.0);
}
