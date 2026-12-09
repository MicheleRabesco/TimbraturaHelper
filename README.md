# WebSTAMP Countdown

Estensione browser (Manifest V3 per Chrome / Edge / Brave) che mostra sia direttamente sulle pagine aziendali (**WebSTAMP** per lo smart working e **HR Next - DMTL_Classic** per le timbrature fisiche con badge in ufficio) sia sul **badge dell'icona nel browser** quanto tempo manca per poter timbrare l'uscita.

## Funzionalità

- **Widget su WebSTAMP (Smart working):** mostra l'orario di ingresso rilevato, l'orario minimo di uscita consentito e un countdown aggiornato ogni secondo.
- **Pill nella topbar su HR Next (Ufficio):** legge la tabella *Entrate / Uscite* da `DMTL_Classic` e mostra il countdown direttamente nella barra superiore di HR Next.
- **Badge e Popup:** mostra il tempo rimanente direttamente sulla barra del browser (selezionando automaticamente la fonte attiva tra WebSTAMP e HR Next) e invia una notifica desktop allo scoccare dell'orario di uscita.
- **Regola predefinita:** conteggio minimo dalle `08:00` + `8h 30m` (es. ingresso `<= 08:00` → uscita `16:30`, `08:01` → `16:31`), personalizzabile dalle impostazioni del popup.

## Installazione

1. Apri `chrome://extensions` (o `edge://extensions`).
2. Attiva la **Modalità sviluppatore**.
3. Clicca **Carica estensione non pacchettizzata** e seleziona questa cartella.
4. Apri o ricarica `https://timbratureweb.gruppoalmaviva.it/#!/`.
