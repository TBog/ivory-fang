import { useEffect, useMemo, useRef, useState } from 'react'
import { jsPDF } from 'jspdf'
import './App.css'

type SurfaceId = 'M' | 'D' | 'O' | 'B' | 'L'
type ClinicalStatus = 'healthy' | 'decayed' | 'missing' | 'planned-treatment'
type ProcedureId = 'none' | 'crown' | 'bridge'
type MaterialId = 'composite' | 'ceramic' | 'zirconia'

interface ToothSurface {
  id: SurfaceId
  status: ClinicalStatus
  procedureId?: Exclude<ProcedureId, 'none'>
}

interface Tooth {
  toothNumber: number
  surfaces: Record<SurfaceId, ToothSurface>
  isSelected: boolean
}

const STORAGE_KEY = 'ivory-fang-mvp-v1'
const SURFACE_IDS: SurfaceId[] = ['M', 'D', 'O', 'B', 'L']

const PRICING_MATRIX: Record<Exclude<ProcedureId, 'none'>, Record<MaterialId, number>> = {
  crown: { composite: 300, ceramic: 800, zirconia: 1200 },
  bridge: { composite: 900, ceramic: 2400, zirconia: 3600 },
}

const TOOTH_LAYOUT = Array.from({ length: 32 }, (_, index) => {
  const topRow = index < 16
  const row = topRow ? 0 : 1
  const col = topRow ? index : 31 - index
  const toothNumber = topRow ? index + 1 : 48 - index

  return {
    toothNumber,
    x: 20 + col * 58,
    y: row === 0 ? 24 : 158,
    width: 52,
    height: 104,
  }
})

const surfaceGeometry: Record<SurfaceId, { x: number; y: number; width: number; height: number }> = {
  M: { x: 2, y: 24, width: 12, height: 52 },
  D: { x: 38, y: 24, width: 12, height: 52 },
  O: { x: 16, y: 34, width: 20, height: 32 },
  B: { x: 14, y: 2, width: 24, height: 20 },
  L: { x: 14, y: 78, width: 24, height: 20 },
}

interface PersistedState {
  material: MaterialId
  selectedProcedure: ProcedureId
  selectedSurfaces: string[]
  surfaceProcedures: Record<string, Exclude<ProcedureId, 'none'>>
}

const createTooth = (toothNumber: number): Tooth => ({
  toothNumber,
  isSelected: false,
  surfaces: {
    M: { id: 'M', status: 'healthy' },
    D: { id: 'D', status: 'healthy' },
    O: { id: 'O', status: 'healthy' },
    B: { id: 'B', status: 'healthy' },
    L: { id: 'L', status: 'healthy' },
  },
})

const buildTeethFromProcedures = (surfaceProcedures: Record<string, Exclude<ProcedureId, 'none'>>) => {
  const teethByNumber = new Map<number, Tooth>()

  TOOTH_LAYOUT.forEach(({ toothNumber }) => {
    teethByNumber.set(toothNumber, createTooth(toothNumber))
  })

  Object.entries(surfaceProcedures).forEach(([key, procedureId]) => {
    const [toothRaw, surfaceId] = key.split('-')
    const tooth = teethByNumber.get(Number(toothRaw))
    if (!tooth || !SURFACE_IDS.includes(surfaceId as SurfaceId)) {
      return
    }

    const validSurfaceId = surfaceId as SurfaceId
    tooth.surfaces[validSurfaceId] = {
      ...tooth.surfaces[validSurfaceId],
      status: 'planned-treatment',
      procedureId,
    }
  })

  return Array.from(teethByNumber.values())
}

const getSurfaceKey = (toothNumber: number, surfaceId: SurfaceId) => `${toothNumber}-${surfaceId}`

const readInitialState = (): PersistedState => {
  if (typeof window === 'undefined') {
    return {
      material: 'composite',
      selectedProcedure: 'crown',
      selectedSurfaces: [],
      surfaceProcedures: {},
    }
  }

  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    return {
      material: 'composite',
      selectedProcedure: 'crown',
      selectedSurfaces: [],
      surfaceProcedures: {},
    }
  }

  try {
    const parsed = JSON.parse(raw) as Partial<PersistedState>
    return {
      material: parsed.material ?? 'composite',
      selectedProcedure: parsed.selectedProcedure ?? 'crown',
      selectedSurfaces: parsed.selectedSurfaces ?? [],
      surfaceProcedures: parsed.surfaceProcedures ?? {},
    }
  } catch {
    return {
      material: 'composite',
      selectedProcedure: 'crown',
      selectedSurfaces: [],
      surfaceProcedures: {},
    }
  }
}

function App() {
  const initial = readInitialState()
  const [surfaceProcedures, setSurfaceProcedures] = useState<Record<string, Exclude<ProcedureId, 'none'>>>(
    initial.surfaceProcedures,
  )
  const [teeth, setTeeth] = useState<Tooth[]>(() => buildTeethFromProcedures(initial.surfaceProcedures))
  const [selectedSurfaces, setSelectedSurfaces] = useState<string[]>(initial.selectedSurfaces)
  const [selectedProcedure, setSelectedProcedure] = useState<ProcedureId>(initial.selectedProcedure)
  const [material, setMaterial] = useState<MaterialId>(initial.material)

  const svgRef = useRef<SVGSVGElement | null>(null)
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null)
  const [dragEnd, setDragEnd] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    const persisted: PersistedState = {
      material,
      selectedProcedure,
      selectedSurfaces,
      surfaceProcedures,
    }

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted))
  }, [material, selectedProcedure, selectedSurfaces, surfaceProcedures])

  const totals = useMemo(() => {
    const procedureCounts: Record<Exclude<ProcedureId, 'none'>, number> = {
      crown: 0,
      bridge: 0,
    }

    Object.values(surfaceProcedures).forEach((procedure) => {
      procedureCounts[procedure] += 1
    })

    const rows = Object.entries(procedureCounts)
      .filter(([, count]) => count > 0)
      .map(([procedure, count]) => {
        const procedureId = procedure as Exclude<ProcedureId, 'none'>
        const unit = PRICING_MATRIX[procedureId][material]
        return {
          procedureId,
          count,
          unit,
          total: unit * count,
        }
      })

    const grandTotal = rows.reduce((sum, row) => sum + row.total, 0)

    return {
      rows,
      grandTotal,
    }
  }, [material, surfaceProcedures])

  const selectedTeeth = useMemo(() => teeth.filter((tooth) => tooth.isSelected).map((tooth) => tooth.toothNumber), [teeth])

  const toSvgPoint = (clientX: number, clientY: number) => {
    const svg = svgRef.current
    if (!svg) {
      return null
    }

    const point = svg.createSVGPoint()
    point.x = clientX
    point.y = clientY
    const matrix = svg.getScreenCTM()

    if (!matrix) {
      return null
    }

    return point.matrixTransform(matrix.inverse())
  }

  const handleSurfaceClick = (toothNumber: number, surfaceId: SurfaceId, event: React.MouseEvent) => {
    event.stopPropagation()

    const key = getSurfaceKey(toothNumber, surfaceId)
    const toggleMode = event.shiftKey || event.ctrlKey || event.metaKey

    setSelectedSurfaces((previous) => {
      if (!toggleMode) {
        return [key]
      }

      if (previous.includes(key)) {
        return previous.filter((entry) => entry !== key)
      }

      return [...previous, key]
    })

    setTeeth((previous) =>
      previous.map((tooth) => {
        if (tooth.toothNumber !== toothNumber) {
          return toggleMode ? tooth : { ...tooth, isSelected: false }
        }

        return {
          ...tooth,
          isSelected: toggleMode ? !tooth.isSelected : true,
        }
      }),
    )
  }

  const handleDragStart = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.target !== event.currentTarget) {
      return
    }

    const point = toSvgPoint(event.clientX, event.clientY)
    if (!point) {
      return
    }

    setDragStart({ x: point.x, y: point.y })
    setDragEnd({ x: point.x, y: point.y })
  }

  const handleDragMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!dragStart) {
      return
    }

    const point = toSvgPoint(event.clientX, event.clientY)
    if (!point) {
      return
    }

    setDragEnd({ x: point.x, y: point.y })
  }

  const handleDragEnd = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!dragStart || !dragEnd) {
      return
    }

    const minX = Math.min(dragStart.x, dragEnd.x)
    const maxX = Math.max(dragStart.x, dragEnd.x)
    const minY = Math.min(dragStart.y, dragEnd.y)
    const maxY = Math.max(dragStart.y, dragEnd.y)

    const additive = event.shiftKey || event.ctrlKey || event.metaKey

    setTeeth((previous) =>
      previous.map((tooth) => {
        const geometry = TOOTH_LAYOUT.find((candidate) => candidate.toothNumber === tooth.toothNumber)
        if (!geometry) {
          return tooth
        }

        const centerX = geometry.x + geometry.width / 2
        const centerY = geometry.y + geometry.height / 2
        const inside = centerX >= minX && centerX <= maxX && centerY >= minY && centerY <= maxY

        if (!inside) {
          return additive ? tooth : { ...tooth, isSelected: false }
        }

        return {
          ...tooth,
          isSelected: additive ? true : inside,
        }
      }),
    )

    setDragStart(null)
    setDragEnd(null)
  }

  const applyProcedureToSelection = () => {
    const keysFromSelectedTeeth = selectedTeeth.flatMap((toothNumber) =>
      SURFACE_IDS.map((surfaceId) => getSurfaceKey(toothNumber, surfaceId)),
    )

    const targetKeys = selectedSurfaces.length > 0 ? selectedSurfaces : keysFromSelectedTeeth

    if (targetKeys.length === 0) {
      return
    }

    setSurfaceProcedures((previous) => {
      const updated = { ...previous }

      targetKeys.forEach((key) => {
        if (selectedProcedure === 'none') {
          delete updated[key]
          return
        }

        updated[key] = selectedProcedure
      })

      return updated
    })

    setTeeth((previous) =>
      previous.map((tooth) => {
        const nextSurfaces = { ...tooth.surfaces }
        SURFACE_IDS.forEach((surfaceId) => {
          const key = getSurfaceKey(tooth.toothNumber, surfaceId)
          if (!targetKeys.includes(key)) {
            return
          }

          if (selectedProcedure === 'none') {
            nextSurfaces[surfaceId] = {
              ...nextSurfaces[surfaceId],
              status: 'healthy',
              procedureId: undefined,
            }
            return
          }

          nextSurfaces[surfaceId] = {
            ...nextSurfaces[surfaceId],
            status: 'planned-treatment',
            procedureId: selectedProcedure,
          }
        })

        return {
          ...tooth,
          surfaces: nextSurfaces,
        }
      }),
    )
  }

  const clearAll = () => {
    setSurfaceProcedures({})
    setSelectedSurfaces([])
    setTeeth(buildTeethFromProcedures({}))
  }

  const exportPdf = async () => {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' })
    const docWithSvg = doc as jsPDF & {
      svg?: (element: SVGSVGElement, options: { x: number; y: number; width: number; height: number }) => Promise<void>
    }

    doc.setFontSize(14)
    doc.text('Treatment Plan Snapshot', 40, 34)
    doc.setFontSize(10)
    doc.text(`Material: ${material}`, 40, 52)

    if (svgRef.current && typeof docWithSvg.svg === 'function') {
      await docWithSvg.svg(svgRef.current, {
        x: 40,
        y: 62,
        width: 515,
        height: 185,
      })
    } else {
      doc.text('SVG preview unavailable in this browser.', 40, 90)
    }

    let cursorY = 276
    doc.setFontSize(11)
    doc.text('Procedures', 40, cursorY)
    cursorY += 18

    if (totals.rows.length === 0) {
      doc.text('No planned procedures.', 40, cursorY)
      cursorY += 18
    }

    totals.rows.forEach((row) => {
      doc.text(
        `${row.procedureId}: ${row.count} x ${row.unit.toLocaleString()} = ${row.total.toLocaleString()}`,
        40,
        cursorY,
      )
      cursorY += 16
    })

    doc.setFontSize(12)
    doc.text(`Grand total: ${totals.grandTotal.toLocaleString()}`, 40, cursorY + 8)
    doc.save(`treatment-plan-${Date.now()}.pdf`)
  }

  return (
    <main>
      <header>
        <h1>Interactive Treatment Planner MVP</h1>
        <p>Shift/Ctrl + click toggles individual surfaces. Drag on the chart background to multi-select teeth.</p>
      </header>

      <section className="layout">
        <article className="panel">
          <h2>Odontogram (2D SVG)</h2>
          <svg
            ref={svgRef}
            viewBox="0 0 968 288"
            className="odontogram"
            onPointerDown={handleDragStart}
            onPointerMove={handleDragMove}
            onPointerUp={handleDragEnd}
          >
            <rect x="0" y="0" width="968" height="288" className="chart-bg" />
            {TOOTH_LAYOUT.map((shape) => {
              const tooth = teeth.find((entry) => entry.toothNumber === shape.toothNumber)
              if (!tooth) {
                return null
              }

              return (
                <g key={shape.toothNumber} transform={`translate(${shape.x}, ${shape.y})`}>
                  <rect
                    x={0}
                    y={0}
                    width={shape.width}
                    height={shape.height}
                    className={tooth.isSelected ? 'tooth-outline active' : 'tooth-outline'}
                  />
                  {SURFACE_IDS.map((surfaceId) => {
                    const surface = tooth.surfaces[surfaceId]
                    const selected = selectedSurfaces.includes(getSurfaceKey(tooth.toothNumber, surfaceId))
                    return (
                      <g key={surfaceId}>
                        <rect
                          x={surfaceGeometry[surfaceId].x}
                          y={surfaceGeometry[surfaceId].y}
                          width={surfaceGeometry[surfaceId].width}
                          height={surfaceGeometry[surfaceId].height}
                          className={`surface ${surface.status} ${selected ? 'selected' : ''}`}
                          onClick={(event) => handleSurfaceClick(tooth.toothNumber, surfaceId, event)}
                        />
                        <text
                          x={surfaceGeometry[surfaceId].x + surfaceGeometry[surfaceId].width / 2}
                          y={surfaceGeometry[surfaceId].y + surfaceGeometry[surfaceId].height / 2 + 3}
                          textAnchor="middle"
                          className="surface-label"
                        >
                          {surfaceId}
                        </text>
                      </g>
                    )
                  })}
                  <text x="26" y="118" textAnchor="middle" className="tooth-number">
                    {shape.toothNumber}
                  </text>
                </g>
              )
            })}

            {dragStart && dragEnd ? (
              <rect
                x={Math.min(dragStart.x, dragEnd.x)}
                y={Math.min(dragStart.y, dragEnd.y)}
                width={Math.abs(dragStart.x - dragEnd.x)}
                height={Math.abs(dragStart.y - dragEnd.y)}
                className="selection-rect"
              />
            ) : null}
          </svg>
        </article>

        <article className="panel controls">
          <h2>Treatment Planner</h2>

          <label>
            Procedure
            <select value={selectedProcedure} onChange={(event) => setSelectedProcedure(event.target.value as ProcedureId)}>
              <option value="crown">Crown</option>
              <option value="bridge">Bridge</option>
              <option value="none">Clear Procedure</option>
            </select>
          </label>

          <label>
            Material Tier
            <select value={material} onChange={(event) => setMaterial(event.target.value as MaterialId)}>
              <option value="composite">Good / Composite</option>
              <option value="ceramic">Better / Ceramic</option>
              <option value="zirconia">Best / Zirconia</option>
            </select>
          </label>

          <div className="actions">
            <button type="button" onClick={applyProcedureToSelection}>
              Apply to Selection
            </button>
            <button type="button" onClick={exportPdf}>
              Export PDF
            </button>
            <button type="button" onClick={clearAll}>
              Reset Plan
            </button>
          </div>

          <p className="meta">
            Selected teeth: {selectedTeeth.length} | Selected surfaces: {selectedSurfaces.length}
          </p>

          <table>
            <thead>
              <tr>
                <th>Procedure</th>
                <th>Qty</th>
                <th>Unit</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {totals.rows.length === 0 ? (
                <tr>
                  <td colSpan={4}>No treatments selected.</td>
                </tr>
              ) : (
                totals.rows.map((row) => (
                  <tr key={row.procedureId}>
                    <td>{row.procedureId}</td>
                    <td>{row.count}</td>
                    <td>{row.unit.toLocaleString()}</td>
                    <td>{row.total.toLocaleString()}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>Grand Total</td>
                <td>{totals.grandTotal.toLocaleString()}</td>
              </tr>
            </tfoot>
          </table>
        </article>
      </section>
    </main>
  )
}

export default App
