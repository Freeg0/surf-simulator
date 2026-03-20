// Wave lip vertex shader — passthrough with world transform
varying vec3  vWorldPos;
varying vec3  vNormal;
varying float vCurl;
varying float vTip;

void main() {
  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
  vNormal   = normalize(normalMatrix * normal);
  // UV encodes curl amount (x) and profile position (y)
  vCurl = uv.x;
  vTip  = uv.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
