import { useParametriStore } from '../parametriStore'
import { buildRecipeSnapshot } from '../../engine/recipeExport/buildRecipeSnapshot'
import { readRecipeProcessValues } from '../../engine/recipeProcessValues'
import type { CalculationResult } from '../../core/calcEngine'

const recommend = { recommended_hold_s: 2.1, confidence: 0.9, points: 20 };
const result = { unified: { packPressione: 120, packTempo: 1.5 } } as CalculationResult;

beforeEach(() => useParametriStore.getState().reset());

function select(result: CalculationResult, policy = recommend) {
  const snapshot = buildRecipeSnapshot({ output: result, recipeFingerprint: 'current' });
  useParametriStore.setState({ result, recipeSnapshot: snapshot, gateFreezeRecommendation: { gateFreeze: policy } });
}

test('updates only confirmed holding time, and reverts the recipe with it', () => {
  select(result);
  expect(readRecipeProcessValues(useParametriStore.getState().result!).holdingTimeSec).toBe(1.5);
  expect(useParametriStore.getState().applyGateFreezeIfEligible(recommend)).toBe(true);
  const state = useParametriStore.getState();
  expect(readRecipeProcessValues(state.result!)).toMatchObject({ holdingPressureBar: 120, holdingTimeSec: 2.1 });
  expect(state.recipeSnapshot?.output).toBe(state.result);
  expect(state.revertGateFreeze()).toBe(true);
  expect(useParametriStore.getState().result).toBe(result);
  expect(useParametriStore.getState().recipeSnapshot?.output).toBe(result);
});
test('refuses another recipe, weak evidence and missing holding values', () => {
  select(result);
  expect(useParametriStore.getState().applyGateFreezeIfEligible({ ...recommend })).toBe(false);
  const weak = { ...recommend, confidence: 0.5 };
  select(result, weak);
  expect(useParametriStore.getState().applyGateFreezeIfEligible(weak)).toBe(false);
  select({ unified: {} } as CalculationResult);
  expect(useParametriStore.getState().applyGateFreezeIfEligible(recommend)).toBe(false);
});
