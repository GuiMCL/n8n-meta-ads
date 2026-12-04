// Reused from smplas/meta-publisher. Copyright (c) 2026 SmplCo. MIT.
// See THIRD_PARTY_NOTICES.md at the Studio repository root.
export type AspectRatio = '9:16' | '1:1' | '4:5';
export function classifyAspect(
  width: number | null,
  height: number | null,
): AspectRatio | null {
  if (!width || !height) return null
  const r = width / height
  // Tolerances ~3% to absorb minor encoding rounding.
  if (Math.abs(r - 9 / 16) < 0.03) return '9:16'
  if (Math.abs(r - 1) < 0.03) return '1:1'
  if (Math.abs(r - 4 / 5) < 0.03) return '4:5'
  return null
}
