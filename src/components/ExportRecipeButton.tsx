import { useState } from 'react';
import { useParametriStore } from '../stores/parametriStore';
import { exportRecipeJson } from '../engine/recipeExport/exportRecipeJson';
import { exportRecipeCsv } from '../engine/recipeExport/exportRecipeCsv';
import { exportRecipePdf } from '../engine/recipeExport/exportRecipePdf';
import { downloadBlob } from '../utils/download';

export { buildExportRecipeSnapshot } from '../engine/recipeExport/buildExportRecipeSnapshot';

export function ExportRecipeButton() {
  const snapshot = useParametriStore(s => s.recipeSnapshot);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(false);
  const onClick = async () => {
    if (!snapshot) return;
    setExporting(true);
    setError(false);
    try {
      const pdf = await exportRecipePdf(snapshot);
      if (useParametriStore.getState().recipeSnapshot !== snapshot) return;
      downloadBlob('recipe.json', new Blob([exportRecipeJson(snapshot)], { type: 'application/json' }));
      downloadBlob('recipe.csv', new Blob([exportRecipeCsv(snapshot)], { type: 'text/csv' }));
      downloadBlob('recipe.pdf', pdf);
    } catch {
      setError(true);
    } finally {
      setExporting(false);
    }
  };

  return <div>
    <button className="fm-action" onClick={onClick} disabled={!snapshot || exporting}>Esporta ricetta</button>
    {error && <p role="alert">Esportazione non riuscita. Riprova.</p>}
  </div>;
}
export default ExportRecipeButton;
