// TypeScript declarations for raw GLSL imports via raw-loader / Turbopack
declare module '*.glsl' {
  const content: string;
  export default content;
}
declare module '*.vert' {
  const content: string;
  export default content;
}
declare module '*.frag' {
  const content: string;
  export default content;
}
