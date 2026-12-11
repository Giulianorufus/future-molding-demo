import { exportDefectOutcomes, importDefectOutcomes, readDefectOutcomes, writeDefectOutcomes } from '../src/services/defectOutcomeArchive';

beforeEach(() => localStorage.clear());

test('merges a validated backup without overwriting existing outcomes', () => {
  const first = { id: 'one', status: 'SUCCESS' as const, notes: 'originale' };
  const second = { id: 'two', status: 'FAILED' as const, notes: 'secondo' };
  writeDefectOutcomes([{ ...first, notes: 'duplicato' }, second]);
  const backup = exportDefectOutcomes();
  writeDefectOutcomes([first]);
  expect(importDefectOutcomes(backup).count).toBe(1);
  expect(readDefectOutcomes()).toEqual([first, second]);
  expect(importDefectOutcomes(backup).count).toBe(0);
  expect(() => importDefectOutcomes(backup.replace('FAILED', 'INVALID'))).toThrow();
  expect(readDefectOutcomes()).toEqual([first, second]);
});
