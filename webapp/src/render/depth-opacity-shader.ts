export const depthOpacityPeelSource = `
layout(location=0) out vec4 color;
uniform sampler2D Depth1;
uniform vec2 SceneDepth;
uniform vec4 OpacityProfile;
uniform bool OpaqueSurface;

void main() {
  float previous = texelFetch(Depth1, ivec2(gl_FragCoord.xy), 0).r;
  if (gl_FragCoord.z <= previous) discard;
  float depth = PerspectiveProjection
    ? CameraDepth.x * CameraDepth.y / (CameraDepth.y - gl_FragCoord.z * (CameraDepth.y - CameraDepth.x))
    : mix(CameraDepth.x, CameraDepth.y, gl_FragCoord.z);
  float t = clamp((depth - SceneDepth.x) / max(SceneDepth.y - SceneDepth.x, 0.00001), 0.0, 1.0);
  float opacity = t <= OpacityProfile.w
    ? mix(OpacityProfile.x, OpacityProfile.y, t / OpacityProfile.w)
    : mix(OpacityProfile.y, OpacityProfile.z, (t - OpacityProfile.w) / (1.0 - OpacityProfile.w));
  color = calc_base_color(!OpaqueSurface);
  color.a = (OpaqueSurface ? 1.0 : clamp(color.a, 0.0, 1.0)) * opacity;
  if (color.a <= 0.0) discard;
}
`;
