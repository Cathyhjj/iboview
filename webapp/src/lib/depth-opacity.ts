export interface DepthOpacityProfile {
  enabled: boolean;
  near: number;
  middle: number;
  far: number;
  middleDepth: number;
}

export const DEFAULT_DEPTH_OPACITY: DepthOpacityProfile = {
  enabled: false, near: 1, middle: .65, far: .15, middleDepth: .5,
};

export function normalizeDepthOpacity(value: unknown): DepthOpacityProfile {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const result = { ...DEFAULT_DEPTH_OPACITY, enabled: input.enabled === true };
  for (const key of ['near', 'middle', 'far', 'middleDepth'] as const) {
    const number = input[key];
    if (typeof number === 'number' && Number.isFinite(number))
      result[key] = Math.max(key === 'middleDepth' ? .01 : 0, Math.min(key === 'middleDepth' ? .99 : 1, number));
  }
  return result;
}

/** Piecewise linear, matching the draggable graph and the fragment shader. */
export function depthOpacityAt(profile: DepthOpacityProfile, depth: number): number {
  if (!profile.enabled) return 1;
  const t = Math.max(0, Math.min(1, depth));
  return t <= profile.middleDepth
    ? profile.near + (profile.middle - profile.near) * t / profile.middleDepth
    : profile.middle + (profile.far - profile.middle) * (t - profile.middleDepth) / (1 - profile.middleDepth);
}
