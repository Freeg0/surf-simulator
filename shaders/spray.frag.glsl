precision highp float;

uniform vec3 uSkyColor;

varying float vAlpha;
varying float vLife;

void main() {
  float dist = length(gl_PointCoord - 0.5) * 2.0;
  if (dist > 1.0) discard;
  float softEdge = 1.0 - dist * dist;

  vec3 color = mix(vec3(0.95, 0.96, 0.92), uSkyColor, 0.1 + vLife * 0.2);
  gl_FragColor = vec4(color, vAlpha * softEdge * 0.6);
}
