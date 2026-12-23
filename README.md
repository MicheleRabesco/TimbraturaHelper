# WebSTAMP & HR Next — Countdown Uscita

**Versione attuale:** `v1.1.0` ([Changelog](CHANGELOG.md))

Estensione browser (Manifest V3 per **Chrome**, **Edge**, **Brave** e altri browser Chromium) che calcola e mostra in tempo reale quanto tempo manca per poter timbrare l'uscita, sia in **smart working** che in **ufficio**.

---

## Funzionalità principali

- **Smart working (`WebSTAMP`):** aggiunge un riquadro *"Countdown Uscita"* nella dashboard di WebSTAMP con orario di ingresso (al secondo), orario minimo di uscita e timer live.
- **Ufficio (`HR Next - DMTL_Classic`):** legge automaticamente le timbrature del badge dalla tab *Entrate / Uscite* e mostra una pillola con il countdown nella barra superiore di HR Next.
- **Badge nella barra del browser:** l'icona dell'estensione mostra i minuti/ore rimanenti (es. `1h20`, `15m`, oppure `OK` in verde quando puoi uscire), visibile da qualsiasi scheda.
- **Notifica desktop:** avviso automatico allo scoccare dell'orario di uscita (disattivabile dalle impostazioni).
- **Auto-timbratura (a comando):** interruttore *una tantum* nel popup (disattivato di default, default `09:00`). Se lo armi e non hai ancora timbrato entro quell'ora, esegue la timbratura di ingresso su WebSTAMP e si disattiva subito dopo (richiede PC acceso, browser aperto e sessione WebSTAMP attiva).
- **Regole personalizzabili:** dal popup dell'estensione puoi modificare l'orario minimo di inizio conteggio e la durata della giornata lavorativa.

---

## Regola di calcolo (predefinita)

- **Inizio conteggio minimo:** `08:00`
- **Durata giornata:** `8 ore e 30 minuti`

| Ingresso | Inizio conteggio | Uscita consentita |
| :--- | :--- | :--- |
| `07:45` | `08:00` | `16:30` |
| `08:00` | `08:00` | `16:30` |
| `08:01` | `08:01` | `16:31` |
| `08:10` | `08:10` | `16:40` |

---

## Installazione (passo dopo passo)

> L'estensione non è pubblicata sullo store: si installa in meno di 2 minuti caricando la cartella sul browser in modalità sviluppatore.

### Passo 1 — Scarica i file sul tuo PC

Scegli una delle due opzioni:

#### Opzione A — Scarica lo ZIP (consigliata se non usi Git)
1. Vai alla pagina delle [**Releases**](https://github.com/MicheleRabesco/TimbraturaHelper/releases) (oppure clicca sul pulsante verde **`<> Code`** → **`Download ZIP`** in alto su questa pagina).
2. Scarica il file `.zip` e **estrailo** in una posizione permanente sul tuo PC (ad esempio `C:\Users\<TuoNome>\Documenti\TimbraturaHelper`).
3. Verifica che dentro la cartella che hai estratto ci sia subito il file `manifest.json` (se Windows crea una doppia cartella `TimbraturaHelper-main\TimbraturaHelper-main`, usa quella più interna che contiene `manifest.json`).

> ⚠️ **Non spostare né eliminare** questa cartella dopo aver installato l'estensione: il browser la legge direttamente da lì.

#### Opzione B — Con Git
```bash
git clone https://github.com/MicheleRabesco/TimbraturaHelper.git
```

---

### Passo 2 — Carica l'estensione nel browser

#### Google Chrome / Brave
1. Apri una nuova scheda, scrivi **`chrome://extensions`** nella barra degli indirizzi e premi **Invio**.
2. In alto a destra, attiva l'interruttore **Modalità sviluppatore** (*Developer mode*).
3. Compariranno nuovi pulsanti in alto a sinistra: clicca su **Carica estensione non pacchettizzata** (*Load unpacked*).
4. Seleziona la cartella dell'estensione (quella che contiene `manifest.json`) e clicca **Seleziona cartella**.

#### Microsoft Edge
1. Apri una nuova scheda, scrivi **`edge://extensions`** nella barra degli indirizzi e premi **Invio**.
2. Nel menu a sinistra (o in basso a sinistra su finestre strette), attiva **Modalità sviluppatore** (*Developer mode*).
3. Clicca su **Carica estensione decompressa** (*Load unpacked*) in alto.
4. Seleziona la cartella dell'estensione (quella che contiene `manifest.json`) e clicca **Seleziona cartella**.

---

### Passo 3 — Fissa l'icona nella barra (consigliato)

1. Clicca sull'icona a forma di **puzzle** (🧩) in alto a destra nella barra del browser.
2. Trova **WebSTAMP Countdown** nella lista e clicca sull'icona della **puntina / occhio** per fissarla nella barra degli strumenti.
3. Da questo momento vedrai sempre il badge con i minuti/ore rimanenti all'uscita.

---

### Passo 4 — Primo utilizzo

1. Apri [**WebSTAMP**](https://timbratureweb.gruppoalmaviva.it/#!/) (in smart working) oppure [**HR Next - DMTL_Classic**](https://gestionepresenze-timelight.gruppoalmaviva.it/main-rest-api/main-frontend/index.html#/DMTL_Classic?functionName=DMTL_Classic) (in ufficio) ed effettua normalmente il login.
2. Il countdown apparirà subito nella pagina e sul badge dell'estensione.
3. Cliccando sull'icona dell'estensione puoi aprire il popup, vedere il riepilogo live e aprire **Impostazioni calcolo** per modificare eventualmente orario minimo, durata giornata o notifiche desktop.

---

## Aggiornamento

Quando esce una nuova versione:
1. Sostituisci i file nella stessa cartella (scaricando il nuovo ZIP oppure eseguendo `git pull` se hai usato Git).
2. Apri `chrome://extensions` (o `edge://extensions`).
3. Clicca l'icona **Aggiorna (`↻`)** sul riquadro dell'estensione.

---

## Risoluzione problemi

- **Il badge mostra `!` rosso:** la sessione è scaduta o non hai ancora effettuato il login. Clicca sull'icona dell'estensione e accedi a WebSTAMP o HR Next.
- **Errore "Manifest file is missing or unreadable":** hai selezionato la cartella esterna invece di quella che contiene direttamente `manifest.json`. Apri la sottocartella e riprova.

---

## Privacy e sicurezza

- L'estensione è **strettamente in sola lettura**: legge esclusivamente gli orari delle tue timbrature usando la tua sessione già autenticata nel browser e **non esegue mai** alcuna timbratura automatica.
- Tutti i calcoli e le impostazioni restano in locale sul tuo browser.
