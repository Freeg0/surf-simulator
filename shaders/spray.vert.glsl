attribute float aLife;
attribute float aSeed;
attribute vec3  aVelocity;

uniform float uTime;
uniform float uBreakX;
uniform float uBreakActive;
uniform float uBarZ;

varying float vAlpha;
varying float vLife;

void main() {
  float age = fract(aLife + uTime * 0.15 + aSeed * 0.5);
  vLife = age;

  // Fade in, live, fade out
  vAlpha = smoothstep(0.0, 0.1, age) * (1.0 - smoothstep(0.6, 1.0, age));
  vAlpha *= uBreakActive;

  // Spawn at the breaking lip
  vec3 spawnPos = vec3(
    uBreakX + (aSeed - 0.5) * 10.0,
    1.8 + aSeed * 0.5,
    uBarZ + 1.0
  );

  // Trajectory: parabolic arc upward and toward beach
  vec3 vel = aVelocity * (0.5 + aSeed * 0.5);
  vec3 pos = spawnPos + vel * age * 3.0;
  pos.y += age * 2.5 - age * age * 4.0;
  pos.y = max(pos.y, 0.0);

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = (3.0 + aSeed * 4.0) * vAlpha * (300.0 / -mvPosition.z);
}
