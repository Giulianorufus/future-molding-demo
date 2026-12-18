# Future Molding

Applicazione locale per impostare un ciclo di stampaggio a iniezione a partire dal CAD di un singolo pezzo.

## Requisiti

- Node.js 20+
- npm

## Avvio

```powershell
npm ci
npm run dev:safe
```

L'applicazione e' disponibile su `http://127.0.0.1:3000`. Il percorso
operatore funziona in locale, senza API. Per avviare separatamente le API:
`npm run backend:start` (predefinito: solo loopback, porta 4000;
`GET /healthz` verifica l'avvio del processo). L'uso remoto richiede
configurazione di database, autenticazione e proxy. La registrazione operatore
è disattivata finché non viene abilitata esplicitamente con
`ALLOW_OPERATOR_REGISTRATION=1`; non crea amministratori.

Per creare il pacchetto desktop eseguire `npm run electron:build`. L'app
installata carica la build inclusa; non richiede un server Vite in esecuzione.
Prima di distribuirla verificare il pacchetto sul sistema operativo di destinazione.

## Flusso operatore

1. Apri il Wizard e carica un disegno STEP/IGES, un GLB autonomo in unità glTF o uno STL in millimetri. L'area XY è un'approssimazione, non la sagoma nell'asse di apertura.
   Il file resta in **Disegni**; riaprirlo avvia una nuova stampata. La ricetta
   non viene ripristinata automaticamente al riavvio. Dopo il calcolo usa
   **Salva stampata** e assegna un nome: **Disegni → Stampate salvate** riapre
   il disegno originale e ricalcola la ricetta con stampo, pressa, vite,
   materiale e attacchi salvati. Puoi scaricare separatamente la ricetta
   archiviata invariata, anche se il ricalcolo non è disponibile.
   Ogni salvataggio conserva una versione; le prove della stessa stampata
   restano collegate. Le prove precedenti senza collegamento restano
   consultabili nel registro generale. L’archivio è locale al browser.
2. Configura stampo: cavita', sistema di alimentazione e, per canale freddo, canali/materozza.
3. Seleziona pressa, modello e diametro vite.
4. Seleziona il materiale e calcola i parametri.
5. Nella schermata Parametri puoi consultare la sintesi, selezionare gate nella simulazione qualitativa e usare **Esporta ricetta** per generare JSON, CSV e PDF.

Il CAD descrive un pezzo singolo: cavita' e canali sono configurazione dello stampo. La simulazione e' qualitativa e non sostituisce un solver Moldflow validato.

## Lettura della forza di chiusura

Il riepilogo separa la stima del motore dal minimo impostabile sul comando macchina.
Un minimo non documentato resta sconosciuto. Se la stima è sotto il minimo,
non si converte automaticamente in un setpoint. La scheda osservata ARBURG
370 U 600-170, vite Ø30, usa 600 kN nominali e 150 kN indicati dal pannello F132
come estremo inferiore; i limiti dell'iniezione non sono documentati nella scheda.
Nella versione salvata si vede l’ultima serie B conforme di un confronto
sullo stesso assetto, con il riferimento impostato o misurato e il conteggio
dei campioni. Non è una validazione del minimo necessario.

## Qualità e carico della stampata

In una versione archiviata, **Carico pressa e stampo** confronta due serie registrate
dall'operatore. Specifica grado/lotto, criterio di idoneità, una sola modifica
effettiva, stesso metodo di misura e condizioni stabilizzate. I dati opzionali
(chiusura impostata o misurata, picco di pressione con riferimento esplicito, tempo
ciclo) restano separati. Uno scarto o un aumento di un altro indicatore non diventa
un successo. Esiti e misure restano associati alla versione specifica in archivio.
La schermata non calcola la forza ottimale, non stima usura o consumo, non autorizza
cambi macchina e non sostituisce le verifiche di reparto.

## Verifiche

```powershell
npm run check
npm run typecheck
npm run build
npm run test:cad:strict
npm run test:e2e
```

L'E2E del Wizard usa `public/sample-drawings/Frutto (1).stp` e verifica caricamento STEP, metriche CAD, scelta stampo/pressa/materiale e calcolo parametri.

## CAD tests (OCCT integration)

The CAD pipeline uses `occt-import-js` via WASM. There are two modes:

### Standard unit tests
Runs without OCCT integration.

```bash
npm test
```

CAD integration tests (gated)

Enable CAD integration tests by setting RUN_CAD_INTEGRATION=1.

```bash
npm run test:cad
```

CAD integration strict (CI / regression)

Strict mode fails if OCCT parsing returns the fail-soft marker features: ["occt-unavailable"].

```bash
npm run test:cad:strict
```

Fixture

The strict integration test requires a valid STEP fixture:

src/lib/tests/fixtures/cad/box_20mm.step

If the fixture is missing or invalid, `test:cad:strict` will fail.

Notes

The OCCT build used in this project exposes readers like ReadStepFile / ReadIgesFile.

STL reader is not guaranteed (many builds do not expose ReadStlFile), therefore the integration test uses STEP only.

## Export ricetta (JSON / CSV / PDF)

Dalla pagina **Parametri** è disponibile il bottone **Esporta ricetta** dopo il calcolo.

Genera tre file con lo snapshot corrente di CAD, stampo, pressa, materiale e calcolo:

- `recipe.json` — snapshot completo del calcolo (meta, input, output, warnings/assumptions).
- `recipe.csv` — estratto con colonne principali (separatore `;`).
- `recipe.pdf` — versione stampabile sintetica.

Comandi utili:

```bash
npm test
npm run smoke:pdf      # esegue lo smoke rapido (usa tsx loader)
npm run samples:recipe # genera samples/recipe.sample.*
npm run gate:freeze:publish # rigenera e pubblica public/gate-freeze/recommended_by_recipeFingerprint.json (vedi gate-freeze-study.md)
npm run policy:publish # append KB -> build -> pubblica public/policy/recommended_by_recipeFingerprint.json (v. docs/KB.md)
```

## Gate Freeze policy

- La policy Gate Freeze genera raccomandazioni di holding time per `recipeFingerprint` (plateau peso vs holding) e le pubblica in `public/gate-freeze/recommended_by_recipeFingerprint.json`.
- In Parametri il confronto usa l’identificatore della ricetta corrente. Il tempo suggerito è applicabile solo su conferma e con un mantenimento già definito; nessuna modifica automatica di pressione o tempo. Il ripristino conserva la ricetta iniziale.
- Il Registro delle prove ha un backup JSON separato. Il ripristino aggiunge solo gli ID non già presenti.
- I CSV di produzione usati per generare la policy **non devono essere committati** nel repo (contengono dati di processo).
- Mantieni i dati reali in percorsi locali (es. `data/production/`) e pubblica solo il JSON “policy” risultante.
- Se una raccomandazione non esiste per un fingerprint, la UI non applica nulla.

I sample generati sono in `samples/`. File temporanei di debug vengono scritti in `tmp/` (ignorata da git).

## Knowledge Base (KB)

Vedi la documentazione operativa: [docs/KB.md](docs/KB.md) — contiene il workflow per popolare la KB locale (`data/kb/cases.json`) e generare la `public/policy/recommended_by_recipeFingerprint.json`.

- Dettagli e workflow KB: vedi `docs/KB.md` (sezione Publish policy)
