export const MM_PER_INCH = 25.4
export const RULER_PX = 200

const USUAL_PPI = 96

export function readPpi(measuredMm: number): number {
  return measuredMm > 0 ? RULER_PX / (measuredMm / MM_PER_INCH) : USUAL_PPI
}

export function zoomForMinis(baseMm: number, gridSize: number, ppi: number): number {
  return baseMm / MM_PER_INCH * ppi / gridSize
}
