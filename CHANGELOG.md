# Changelog

Tutte le modifiche principali del progetto sono documentate in questo file, seguendo il [Semantic Versioning](https://semver.org/).

## [1.1.0] - 2026-12-23

### Aggiunto
- **Auto-timbratura (a comando):** interruttore nel popup (disattivato di default) con orario limite personalizzabile (default `09:00`). Se armato, verifica all'ora impostata che non ci siano già timbrature e, in assenza, esegue una sola timbratura di ingresso su WebSTAMP disattivandosi poi automaticamente.

## [1.0.0] - 2026-12-09

### Aggiunto
- **Supporto WebSTAMP (Smart working):** widget *"Countdown Uscita"* nella dashboard con lettura precisa ai secondi da `/api/stamp/today` e fallback DOM.
- **Supporto HR Next (`DMTL_Classic`, Ufficio):** pillola countdown nella barra superiore (`div.layout-topbar`) con lettura delle timbrature dalla tabella *Entrate / Uscite*.
- **Badge & Popup:** tempo rimanente visibile sull'icona della barra del browser (selezione automatica tra WebSTAMP e HR Next) e popup con countdown live.
- **Notifiche desktop:** avviso automatico al raggiungimento dell'orario minimo di uscita.
- **Impostazioni personalizzabili:** orario minimo di inizio conteggio (default `08:00`), durata giornata (default `8h 30m`) e attivazione/disattivazione notifiche.
