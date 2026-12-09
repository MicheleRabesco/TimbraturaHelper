# WebSTAMP & HR Next — Countdown Uscita

**Versione attuale:** `v1.0.0` ([Changelog](CHANGELOG.md))

Estensione browser (Manifest V3 per **Chrome**, **Edge**, **Brave** e altri browser Chromium) che calcola e mostra in tempo reale quanto tempo manca per poter timbrare l'uscita, sia in **smart working** che in **ufficio**.

---

## Funzionalità principali

- **Smart working (`WebSTAMP`):** aggiunge un riquadro *"Countdown Uscita"* nella dashboard di WebSTAMP con orario di ingresso (al secondo), orario minimo di uscita e timer live.
- **Ufficio (`HR Next - DMTL_Classic`):** legge automaticamente le timbrature del badge dalla tab *Entrate / Uscite* e mostra una pillola con il countdown nella barra superiore di HR Next.
- **Badge nella barra del browser:** l'icona dell'estensione mostra i minuti/ore rimanenti (es. `1h20`, `15m`, oppure `OK` in verde quando puoi uscire), visibile da qualsiasi scheda.
- **Notifica desktop:** avviso automatico allo scoccare dell'orario di uscita (disattivabile dalle impostazioni).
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

## Installazione

### 1. Scarica l'estensione

**Opzione A — Scarica lo ZIP (più semplice):**
1. Clicca sul pulsante verde **`<> Code`** in alto su questa pagina e scegli **`Download ZIP`**.
2. Estrai il file `.zip` in una cartella fissa sul tuo PC (es. `Documenti\webstamp-countdown-extension`).
   > ⚠️ **Importante:** non eliminare o spostare la cartella dopo l'installazione, altrimenti il browser non troverà più l'estensione.

**Opzione B — Con Git:**
```bash
git clone https://github.com/MicheleRabesco/webstamp-countdown-extension.git
```

### 2. Caricala nel browser

1. Apri la pagina delle estensioni digitando nella barra degli indirizzi:
   - **Google Chrome / Brave:** `chrome://extensions`
   - **Microsoft Edge:** `edge://extensions`
2. Attiva l'interruttore **Modalità sviluppatore** (*Developer mode*) in alto a destra (o nel menu a sinistra su Edge).
3. Clicca su **Carica estensione non pacchettizzata** (*Load unpacked*).
4. Seleziona la cartella estratta (quella che contiene il file `manifest.json`).
5. *(Consigliato)* Clicca sull'icona del puzzle nella barra del browser e **fissa (pin)** l'estensione per vedere sempre il badge con il tempo rimanente.

---

## Aggiornamento

Quando viene rilasciata una nuova versione:
1. Scarica nuovamente i file (oppure esegui `git pull` nella cartella).
2. Apri `chrome://extensions` (o `edge://extensions`).
3. Clicca l'icona **Aggiorna (`↻`)** sul riquadro dell'estensione.

---

## Privacy e sicurezza

- L'estensione è **strettamente in sola lettura**: legge esclusivamente gli orari delle tue timbrature usando la tua sessione già autenticata nel browser e **non esegue mai** alcuna timbratura automatica.
- Tutti i calcoli e le impostazioni restano in locale sul tuo browser.
