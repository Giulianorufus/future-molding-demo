import { render, screen } from '@testing-library/react'
import ClampEvidence from './ClampEvidence'
import { buildRecipeSnapshot } from '@/engine/recipeExport/buildRecipeSnapshot'

test('distingue stima, minimo documentato e assenza di una prova', () => {
  const snapshot = buildRecipeSnapshot({
    input: { cad: { projectedAreaCm2: 10 } },
    press: { limits: { minClampSetpointKn: 150 } },
  })
  render(<ClampEvidence estimateTon={7.3} snapshot={snapshot} />)
  expect(screen.getByText('71,6 kN')).toBeTruthy()
  expect(screen.getByText('150 kN')).toBeTruthy()
  expect(screen.getByText('Nessuna prova associata')).toBeTruthy()
  expect(screen.getByText(/Non trasferire il valore alla pressa/)).toBeTruthy()
})

test('non mostra un ripiego di calcolo come stima geometrica né inventa il minimo', () => {
  const snapshot = buildRecipeSnapshot({ input: { cad: { projectedAreaCm2: null } } })
  render(<ClampEvidence estimateTon={43} snapshot={snapshot} />)
  expect(screen.getByText('Da determinare')).toBeTruthy()
  expect(screen.getByText('Non documentato')).toBeTruthy()
  expect(screen.queryByText(/421.* kN/)).toBeNull()
  expect(screen.queryByText(/Non trasferire il valore alla pressa/)).toBeNull()
})
