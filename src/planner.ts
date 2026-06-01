export type SurfaceId = 'M' | 'D' | 'O' | 'B' | 'L'
export type ProcedureId = 'crown' | 'bridge'
export type MaterialId = 'composite' | 'ceramic' | 'zirconia'
export type ClinicalStatus = 'healthy' | 'decayed' | 'missing' | 'planned-treatment'

export interface ToothSurface {
  id: SurfaceId
  status: ClinicalStatus
  procedureId?: ProcedureId
}

export interface Tooth {
  toothNumber: number
  surfaces: Record<SurfaceId, ToothSurface>
  isSelected: boolean
}

export interface PlanLine {
  procedureId: ProcedureId
  count: number
}

export const SURFACE_IDS: SurfaceId[] = ['M', 'D', 'O', 'B', 'L']

export const MATERIAL_LABELS: Record<MaterialId, string> = {
  composite: 'Good · Composite',
  ceramic: 'Better · Ceramic',
  zirconia: 'Best · Zirconia',
}

export const PROCEDURE_LABELS: Record<ProcedureId, string> = {
  crown: 'Crown',
  bridge: 'Bridge',
}

export const PRICING_MATRIX: Record<ProcedureId, Record<MaterialId, number>> = {
  crown: { composite: 300, ceramic: 800, zirconia: 1200 },
  bridge: { composite: 900, ceramic: 2400, zirconia: 3600 },
}

const createSurface = (id: SurfaceId): ToothSurface => ({
  id,
  status: 'healthy',
})

export const createInitialTeeth = (): Tooth[] =>
  Array.from({ length: 32 }, (_, index) => {
    const toothNumber = index + 1

    return {
      toothNumber,
      isSelected: false,
      surfaces: {
        M: createSurface('M'),
        D: createSurface('D'),
        O: createSurface('O'),
        B: createSurface('B'),
        L: createSurface('L'),
      },
    }
  })

export const surfaceKey = (toothNumber: number, surfaceId: SurfaceId): string =>
  `${toothNumber}-${surfaceId}`

export const summarizePlan = (teeth: Tooth[]): PlanLine[] => {
  const totals: Record<ProcedureId, number> = {
    crown: 0,
    bridge: 0,
  }

  for (const tooth of teeth) {
    for (const surfaceId of SURFACE_IDS) {
      const surface = tooth.surfaces[surfaceId]
      if (surface.status === 'planned-treatment' && surface.procedureId) {
        totals[surface.procedureId] += 1
      }
    }
  }

  return (Object.keys(totals) as ProcedureId[])
    .filter((procedureId) => totals[procedureId] > 0)
    .map((procedureId) => ({
      procedureId,
      count: totals[procedureId],
    }))
}

export const calculateTotal = (plan: PlanLine[], materialId: MaterialId): number =>
  plan.reduce(
    (total, line) => total + PRICING_MATRIX[line.procedureId][materialId] * line.count,
    0,
  )
