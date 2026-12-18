import { buildRecipeSnapshot } from './buildRecipeSnapshot';
import type { RecipeSnapshot } from './recipeTypes';
import type { DrawingState } from '../../stores/drawingStore';
import { materialLibrary } from '../../data/materialLibrary';
import { normalizeStringArray } from '../../lib/normalizeOutput';

export function buildExportRecipeSnapshot({
  input,
  output,
  drawing,
  press,
  screwDiameterMm,
  material,
  fingerprint,
}: {
  input: Record<string, any> | null;
  output: Record<string, any> | null;
  drawing: DrawingState;
  fingerprint?: string;
  press: { id: string; name: string; tonnellaggio: number; shotVolumeCm3: number; maxPressureBar: number; maxSpeedMmPerS: number; minClampSetpointKn?: number; minClampSetpointSource?: string } | null;
  screwDiameterMm: number | null;
  material: { id: string; name: string; densityGPerCm3?: number; meltIndex?: number | null; recommendedTemperatureC?: number | null } | null;
}): RecipeSnapshot {
  const canonicalMaterial = material ? materialLibrary.byId(material.id) : undefined;
  const densityGPerCm3 = material?.densityGPerCm3 ?? canonicalMaterial?.density_g_cm3;
  const warnings = [output?.warnings, output?.unified?.warnings].flatMap((items) =>
    Array.isArray(items) ? items.filter((item): item is string => typeof item === 'string') : [],
  );
  return buildRecipeSnapshot({
    recipeFingerprint: fingerprint,
    input: {
      ...(input ?? {}),
      ...(typeof output?.shotVolumeCm3 === 'number' ? { shotVolumeCm3: output.shotVolumeCm3 } : {}),
      cad: {
        volumeCm3: drawing.volumeCm3,
        projectedAreaCm2: drawing.surfaceCm2,
        boundingBoxMm: drawing.boundingBox,
        fileName: drawing.sourceFileName,
        geometryHash: drawing.geometryHash ?? undefined,
        areaBasis: drawing.areaBasis,
        sourceFormat: drawing.sourceFileName?.split('.').pop()?.toUpperCase(),
      },
      mold: {
        cavityCount: drawing.cavityCount,
        cavityCountConfirmed: drawing.cavityCountConfirmed,
        footprintXmm: drawing.moldFootprintXmm,
        footprintYmm: drawing.moldFootprintYmm,
        heightMm: drawing.moldHeightMm,
        requiredOpeningMm: drawing.requiredOpeningMm,
        feedSystem: drawing.feedSystem,
        runnerVolumeCm3: drawing.runnerVolumeCm3,
        runnerProjectedAreaCm2: drawing.runnerProjectedAreaCm2,
      },
    },
    output: output ?? {},
    press: press
      ? {
          id: press.id,
          model: press.name,
          screwDiameter_mm: screwDiameterMm ?? undefined,
          limits: {
            tonnellaggio: press.tonnellaggio,
            shotVolumeCm3: press.shotVolumeCm3,
            maxPressureBar: press.maxPressureBar,
            maxSpeedMmPerS: press.maxSpeedMmPerS,
            ...(press.minClampSetpointKn !== undefined ? {
              minClampSetpointKn: press.minClampSetpointKn,
              minClampSetpointSource: press.minClampSetpointSource,
            } : {}),
          },
        }
      : undefined,
    material: material
      ? {
          id: material.id,
          name: material.name,
          factors: {
            densityGPerCm3: densityGPerCm3 ?? 0,
            meltIndex: material.meltIndex ?? canonicalMaterial?.mvr_g_10min?.typical ?? 0,
            recommendedTemperatureC: material.recommendedTemperatureC ?? canonicalMaterial?.meltTemp_C.typical ?? 0,
          },
        }
      : undefined,
    warnings: normalizeStringArray(warnings),
    assumptions: (output as any)?.assumptions ?? [],
    defect: (output as any)?.defect ?? null,
  });
}
