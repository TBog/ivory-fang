<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { jsPDF } from 'jspdf'
import 'svg2pdf.js'
import {
  calculateTotal,
  createInitialTeeth,
  MATERIAL_LABELS,
  PROCEDURE_LABELS,
  PRICING_MATRIX,
  summarizePlan,
  SURFACE_IDS,
  type MaterialId,
  type ProcedureId,
  type SurfaceId,
  type Tooth,
  surfaceKey,
} from './planner'

const STORAGE_KEY = 'ivory-fang-treatment-planner'
const TOOTH_WIDTH = 42
const TOOTH_HEIGHT = 52
const TOOTH_GAP_X = 6
const TOOTH_GAP_Y = 22
const BOARD_PADDING = 12
const SVG_WIDTH = BOARD_PADDING * 2 + 16 * TOOTH_WIDTH + 15 * TOOTH_GAP_X
const SVG_HEIGHT = BOARD_PADDING * 2 + 2 * TOOTH_HEIGHT + TOOTH_GAP_Y
const SVG_STYLE_PROPERTIES = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-opacity',
  'stroke-width',
  'stroke-dasharray',
  'opacity',
  'font-size',
  'font-family',
  'font-weight',
  'text-anchor',
  'dominant-baseline',
]

type DragMode = 'replace' | 'add' | 'toggle'

interface ToothLayout {
  x: number
  y: number
  width: number
  height: number
}

const teeth = ref<Tooth[]>(createInitialTeeth())
const selectedMaterialId = ref<MaterialId>('composite')
const selectedProcedureId = ref<ProcedureId>('crown')
const selectedToothNumbers = ref<Set<number>>(new Set())
const selectedSurfaceKeys = ref<Set<string>>(new Set())
const svgRef = ref<SVGSVGElement | null>(null)

const dragSelection = ref<{
  startX: number
  startY: number
  endX: number
  endY: number
  mode: DragMode
} | null>(null)

const toothLayouts = computed<Record<number, ToothLayout>>(() => {
  const layout: Record<number, ToothLayout> = {}

  for (let index = 0; index < 32; index += 1) {
    const toothNumber = index + 1
    const isUpperArc = index < 16
    const column = isUpperArc ? index : 31 - index
    const rowOffset = isUpperArc ? 0 : TOOTH_HEIGHT + TOOTH_GAP_Y
    const x = BOARD_PADDING + column * (TOOTH_WIDTH + TOOTH_GAP_X)
    const y = BOARD_PADDING + rowOffset

    layout[toothNumber] = {
      x,
      y,
      width: TOOTH_WIDTH,
      height: TOOTH_HEIGHT,
    }
  }

  return layout
})

const planSummary = computed(() => summarizePlan(teeth.value))

const pricedPlan = computed(() =>
  planSummary.value.map((line) => ({
    ...line,
    unitPrice: PRICING_MATRIX[line.procedureId][selectedMaterialId.value],
    totalPrice: PRICING_MATRIX[line.procedureId][selectedMaterialId.value] * line.count,
  })),
)

const totalPrice = computed(() => calculateTotal(planSummary.value, selectedMaterialId.value))

const dragRect = computed(() => {
  if (!dragSelection.value) {
    return null
  }

  const { startX, startY, endX, endY } = dragSelection.value

  return {
    x: Math.min(startX, endX),
    y: Math.min(startY, endY),
    width: Math.abs(endX - startX),
    height: Math.abs(endY - startY),
  }
})

const allMaterials = computed(() =>
  Object.entries(MATERIAL_LABELS).map(([id, label]) => ({
    id: id as MaterialId,
    label,
  })),
)

const allProcedures = computed(() =>
  Object.entries(PROCEDURE_LABELS).map(([id, label]) => ({
    id: id as ProcedureId,
    label,
  })),
)

const syncToothSelection = (): void => {
  const selected = selectedToothNumbers.value
  for (const tooth of teeth.value) {
    tooth.isSelected = selected.has(tooth.toothNumber)
  }
}

const getPointerPoint = (event: PointerEvent): { x: number; y: number } | null => {
  const svg = svgRef.value
  if (!svg) {
    return null
  }

  const point = svg.createSVGPoint()
  point.x = event.clientX
  point.y = event.clientY
  const matrix = svg.getScreenCTM()

  if (!matrix) {
    return null
  }

  const transformed = point.matrixTransform(matrix.inverse())
  return { x: transformed.x, y: transformed.y }
}

const getDragMode = (event: PointerEvent): DragMode => {
  if (event.ctrlKey || event.metaKey) {
    return 'toggle'
  }

  return event.shiftKey ? 'add' : 'replace'
}

const updateSelectionFromToothSet = (nextSelection: Set<number>): void => {
  selectedToothNumbers.value = nextSelection
  syncToothSelection()
}

const toggleToothSelection = (toothNumber: number, keepExisting: boolean): void => {
  const next = keepExisting ? new Set(selectedToothNumbers.value) : new Set<number>()

  if (next.has(toothNumber)) {
    next.delete(toothNumber)
  } else {
    next.add(toothNumber)
  }

  updateSelectionFromToothSet(next)
}

const onToothClick = (event: MouseEvent, toothNumber: number): void => {
  const keepExisting = event.shiftKey || event.ctrlKey || event.metaKey
  toggleToothSelection(toothNumber, keepExisting)
}

const onSurfaceClick = (event: MouseEvent, toothNumber: number, surfaceId: SurfaceId): void => {
  const key = surfaceKey(toothNumber, surfaceId)
  const isMultiMode = event.shiftKey || event.ctrlKey || event.metaKey
  const nextSurfaces = isMultiMode ? new Set(selectedSurfaceKeys.value) : new Set<string>()

  if (isMultiMode && nextSurfaces.has(key)) {
    nextSurfaces.delete(key)
  } else {
    nextSurfaces.add(key)
  }

  selectedSurfaceKeys.value = nextSurfaces

  const nextTeeth = isMultiMode ? new Set(selectedToothNumbers.value) : new Set<number>()
  nextTeeth.add(toothNumber)
  updateSelectionFromToothSet(nextTeeth)
}

const startDragSelection = (event: PointerEvent): void => {
  const point = getPointerPoint(event)
  if (!point) {
    return
  }

  dragSelection.value = {
    startX: point.x,
    startY: point.y,
    endX: point.x,
    endY: point.y,
    mode: getDragMode(event),
  }
}

const onSvgPointerDown = (event: PointerEvent): void => {
  startDragSelection(event)
}

const onSvgPointerMove = (event: PointerEvent): void => {
  const activeDrag = dragSelection.value
  if (!activeDrag) {
    return
  }

  const point = getPointerPoint(event)
  if (!point) {
    return
  }

  activeDrag.endX = point.x
  activeDrag.endY = point.y
}

const intersects = (rectA: ToothLayout, rectB: ToothLayout): boolean =>
  rectA.x < rectB.x + rectB.width &&
  rectA.x + rectA.width > rectB.x &&
  rectA.y < rectB.y + rectB.height &&
  rectA.y + rectA.height > rectB.y

const finishDragSelection = (): void => {
  const activeDrag = dragSelection.value
  const dragBox = dragRect.value
  dragSelection.value = null

  if (!activeDrag || !dragBox || dragBox.width < 3 || dragBox.height < 3) {
    return
  }

  const selectedByDrag = new Set<number>()
  const mode = activeDrag.mode

  for (const [number, layout] of Object.entries(toothLayouts.value)) {
    if (intersects(layout, dragBox)) {
      selectedByDrag.add(Number(number))
    }
  }

  const next =
    mode === 'replace' ? new Set<number>() : new Set<number>(selectedToothNumbers.value)

  for (const number of selectedByDrag) {
    if (mode === 'toggle' && next.has(number)) {
      next.delete(number)
    } else {
      next.add(number)
    }
  }

  updateSelectionFromToothSet(next)
}

const onSvgPointerUp = (): void => {
  finishDragSelection()
}

const applyProcedure = (): void => {
  if (selectedSurfaceKeys.value.size > 0) {
    for (const key of selectedSurfaceKeys.value) {
      const [toothNumberRaw, surfaceIdRaw] = key.split('-')
      const tooth = teeth.value.find((item) => item.toothNumber === Number(toothNumberRaw))
      const surfaceId = surfaceIdRaw as SurfaceId

      if (!tooth || !tooth.surfaces[surfaceId]) {
        continue
      }

      tooth.surfaces[surfaceId].status = 'planned-treatment'
      tooth.surfaces[surfaceId].procedureId = selectedProcedureId.value
    }

    return
  }

  for (const tooth of teeth.value) {
    if (!selectedToothNumbers.value.has(tooth.toothNumber)) {
      continue
    }

    for (const surfaceId of SURFACE_IDS) {
      tooth.surfaces[surfaceId].status = 'planned-treatment'
      tooth.surfaces[surfaceId].procedureId = selectedProcedureId.value
    }
  }
}

const clearSelection = (): void => {
  selectedSurfaceKeys.value = new Set()
  updateSelectionFromToothSet(new Set())
}

const resetPlan = (): void => {
  teeth.value = createInitialTeeth()
  clearSelection()
}

const getCurrency = (amount: number): string =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount)

const cloneSvgForPdf = (svg: SVGSVGElement): SVGSVGElement => {
  const clone = svg.cloneNode(true) as SVGSVGElement
  const sourceNodes = [svg, ...Array.from(svg.querySelectorAll('*'))]
  const cloneNodes = [clone, ...Array.from(clone.querySelectorAll('*'))]
  const nodeCount = Math.min(sourceNodes.length, cloneNodes.length)

  for (let index = 0; index < nodeCount; index += 1) {
    const sourceNode = sourceNodes[index]
    const cloneNode = cloneNodes[index]
    const computedStyle = window.getComputedStyle(sourceNode)

    for (const property of SVG_STYLE_PROPERTIES) {
      const value = computedStyle.getPropertyValue(property)
      if (value) {
        ;(cloneNode as SVGElement).style.setProperty(property, value)
      }
    }
  }

  return clone
}

const exportPdf = async (): Promise<void> => {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })

  doc.setFontSize(16)
  doc.text('Interactive Treatment Plan', 40, 40)
  doc.setFontSize(10)
  doc.text(`Material tier: ${MATERIAL_LABELS[selectedMaterialId.value]}`, 40, 58)
  doc.textWithLink('Open live planner', 40, 74, { url: window.location.href })

  const svg = svgRef.value
  if (svg) {
    const styledClone = cloneSvgForPdf(svg)
    await doc.svg(styledClone, {
      x: 40,
      y: 88,
      width: 515,
      height: 245,
    })
  }

  let y = 356
  doc.setFontSize(12)
  doc.text('Itemized procedures', 40, y)
  y += 20

  if (pricedPlan.value.length === 0) {
    doc.setFontSize(10)
    doc.text('No planned procedures yet.', 40, y)
  } else {
    doc.setFontSize(10)
    doc.text('Procedure', 40, y)
    doc.text('Qty', 220, y)
    doc.text('Unit', 280, y)
    doc.text('Line Total', 360, y)
    y += 14

    for (const line of pricedPlan.value) {
      doc.text(PROCEDURE_LABELS[line.procedureId], 40, y)
      doc.text(String(line.count), 220, y)
      doc.text(getCurrency(line.unitPrice), 280, y)
      doc.text(getCurrency(line.totalPrice), 360, y)
      y += 16
    }
  }

  y = Math.max(y + 10, 432)
  doc.setFontSize(12)
  doc.text('Material scenarios', 40, y)
  y += 18
  doc.setFontSize(10)
  for (const [materialId, materialLabel] of Object.entries(MATERIAL_LABELS) as [
    MaterialId,
    string,
  ][]) {
    const scenarioTotal = calculateTotal(planSummary.value, materialId)
    const selectedTag = materialId === selectedMaterialId.value ? ' (selected)' : ''
    doc.text(`${materialLabel}${selectedTag}: ${getCurrency(scenarioTotal)}`, 40, y)
    y += 14
  }

  y += 8
  doc.setFontSize(12)
  doc.text(`Estimated total: ${getCurrency(totalPrice.value)}`, 40, y)
  doc.setFontSize(9)
  doc.text('Assumption: totals are based on planned surfaces and do not include taxes or discounts.', 40, y + 14)
  doc.save('treatment-plan.pdf')
}

const surfaceClass = (tooth: Tooth, surfaceId: SurfaceId): string[] => {
  const key = surfaceKey(tooth.toothNumber, surfaceId)
  const surface = tooth.surfaces[surfaceId]

  return [
    'surface',
    `status-${surface.status}`,
    selectedSurfaceKeys.value.has(key) ? 'surface-selected' : '',
  ]
}

watch(
  [teeth, selectedMaterialId],
  () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        teeth: teeth.value,
        materialId: selectedMaterialId.value,
      }),
    )
  },
  { deep: true },
)

onMounted(() => {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    return
  }

  try {
    const parsed = JSON.parse(raw) as {
      teeth?: Tooth[]
      materialId?: MaterialId
    }

    if (Array.isArray(parsed.teeth) && parsed.teeth.length === 32) {
      teeth.value = parsed.teeth
    }

    if (parsed.materialId && parsed.materialId in MATERIAL_LABELS) {
      selectedMaterialId.value = parsed.materialId
    }

    syncToothSelection()
  } catch {
    localStorage.removeItem(STORAGE_KEY)
  }
})
</script>

<template>
  <main>
    <header>
      <h1>Treatment Planner MVP</h1>
      <p>Shift/Ctrl-click surfaces or drag a box on the odontogram to plan multiple teeth quickly.</p>
    </header>

    <section class="controls">
      <label>
        Procedure
        <select v-model="selectedProcedureId">
          <option v-for="procedure in allProcedures" :key="procedure.id" :value="procedure.id">
            {{ procedure.label }}
          </option>
        </select>
      </label>

      <label>
        Material Tier
        <select v-model="selectedMaterialId">
          <option v-for="material in allMaterials" :key="material.id" :value="material.id">
            {{ material.label }}
          </option>
        </select>
      </label>

      <div class="actions">
        <button type="button" @click="applyProcedure">Apply Procedure</button>
        <button type="button" class="secondary" @click="clearSelection">Clear Selection</button>
        <button type="button" class="secondary" @click="resetPlan">Reset Plan</button>
        <button type="button" class="secondary" @click="exportPdf">Export PDF</button>
      </div>
    </section>

    <section class="layout">
      <article class="odontogram-panel">
        <h2>Interactive Odontogram (2D SVG)</h2>
        <svg
          ref="svgRef"
          :viewBox="`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`"
          role="img"
          aria-label="Interactive 32-tooth odontogram"
          @pointerdown="onSvgPointerDown"
          @pointermove="onSvgPointerMove"
          @pointerup="onSvgPointerUp"
          @pointerleave="onSvgPointerUp"
        >
          <g v-for="tooth in teeth" :key="tooth.toothNumber">
            <g
              :transform="`translate(${toothLayouts[tooth.toothNumber].x}, ${toothLayouts[tooth.toothNumber].y})`"
              class="tooth"
              :class="{ selected: tooth.isSelected }"
              @click.stop="onToothClick($event, tooth.toothNumber)"
            >
              <rect class="tooth-frame" :width="TOOTH_WIDTH" :height="TOOTH_HEIGHT" rx="5" />

              <polygon
                :class="surfaceClass(tooth, 'B')"
                points="8,2 34,2 28,15 14,15"
                @click.stop="onSurfaceClick($event, tooth.toothNumber, 'B')"
              />
              <polygon
                :class="surfaceClass(tooth, 'L')"
                points="14,37 28,37 34,50 8,50"
                @click.stop="onSurfaceClick($event, tooth.toothNumber, 'L')"
              />
              <polygon
                :class="surfaceClass(tooth, 'M')"
                points="2,8 15,14 15,38 2,44"
                @click.stop="onSurfaceClick($event, tooth.toothNumber, 'M')"
              />
              <polygon
                :class="surfaceClass(tooth, 'D')"
                points="40,8 27,14 27,38 40,44"
                @click.stop="onSurfaceClick($event, tooth.toothNumber, 'D')"
              />
              <rect
                :class="surfaceClass(tooth, 'O')"
                x="14"
                y="15"
                width="14"
                height="22"
                rx="3"
                @click.stop="onSurfaceClick($event, tooth.toothNumber, 'O')"
              />

              <text x="21" y="30" text-anchor="middle" dominant-baseline="middle">
                {{ tooth.toothNumber }}
              </text>
            </g>
          </g>

          <rect
            v-if="dragRect"
            class="drag-box"
            :x="dragRect.x"
            :y="dragRect.y"
            :width="dragRect.width"
            :height="dragRect.height"
          />
        </svg>
      </article>

      <article class="summary-panel">
        <h2>Material Comparison</h2>
        <table>
          <thead>
            <tr>
              <th>Procedure</th>
              <th>Qty (surfaces)</th>
              <th>Unit</th>
              <th>Line Total</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="pricedPlan.length === 0">
              <td colspan="4">No procedures planned.</td>
            </tr>
            <tr v-for="line in pricedPlan" :key="line.procedureId">
              <td>{{ PROCEDURE_LABELS[line.procedureId] }}</td>
              <td>{{ line.count }}</td>
              <td>{{ getCurrency(line.unitPrice) }}</td>
              <td>{{ getCurrency(line.totalPrice) }}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <th colspan="3">Estimated Total</th>
              <th>{{ getCurrency(totalPrice) }}</th>
            </tr>
          </tfoot>
        </table>
      </article>
    </section>
  </main>
</template>
