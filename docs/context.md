# Córrer a prop · Guia de continuïtat

Andreu pot alternar entre Claude Code i Codex en la mateixa carpeta. Les regles compartides estan en [AGENTS.md](../AGENTS.md). Esta guia conserva les decisions i el treball pendent encara que la sessió comence sense historial de xat.

## Estat del relleu · 20 de desembre de 2026

- **Catàleg sincronitzat**. En integrar els 29 commits fins a `5b44312` s’ha comprovat que GitHub ja contenia les aportacions locals, incloses les dues carreres de Requena, Dorsal1, els 28 recorreguts i el bloqueig manual de les distàncies de Paiporta–Picanya. S’han conservat les observacions automàtiques més recents. La còpia de reserva local del catàleg anterior ja està conciliada.
- **Revisió de distàncies (Claude Code)**. La sincronització havia deixat la 10K Ibercaja només amb 5 km: VCR té dues fitxes per a la cursa i les observacions es guardaven per font. Ara es guarden per font i fitxa (`observationKey` en `scripts/sync/core.mjs`), i un canvi d’una fitxa només lleva les distàncies que eixa fitxa publicava abans. També s’ha corregit: abonaments de circuit amb numeral davant, «Medio Maratón» llegida com a marató, frases de FDM sobre la Mitja i la Marató, i modalitats de Cronorunner d’1 m (donacions, dorsals solidaris, talles). En el catàleg: Ibercaja 5/10 km, Barx 11/21 km amb el track oficial de 2026, Moncada 2,5 km, plànol de 2025 de Montserrat com a edició anterior, fusió dels duplicats de la 15K Nocturna i la Mitja de València, i retirada de l’abonament del 22º Circuit i de la gala de l’Horta Sud. Les distàncies d’Ibercaja, Barx i Moncada estan bloquejades. Les curses infantils es mantenen en les distàncies per decisió d’Andreu.
- **Míting d’atletisme**. La primera sincronització amb el codi nou va afegir el «Meeting Maratón València 2027» (míting en pista) com a marató; ara `notRunning` exclou els mítings i la fitxa s’ha retirat.
- **Tracks revisats (Claude Code)**. Curses del 21 al 27 de desembre i totes les de gener de 2027, publicades a `main` (`275e7e7`): tracks de 2027 de La Foguera, plànols de 2027 d’Ibercaja 10K i 5K, Galápagos 3F i Never Stop Running, recorregut de Garmin de Bombers Xàtiva i track de 2020 de Xeraco com a edició anterior. Correccions: La Foguera 20,5 km, Sumatrail 20/12 km, Bombers a les 10:05 i Rodanes a les 08:30. Bloquejats: distàncies de La Foguera i Sumatrail i hora de Bombers. Sense track publicat encara: Picaio 11K (els tracks es publicaran a xarxes), Castell, ADT Albalat, Alzira, Sumatrail i les quatre de Cronorunner.
- **Pendent**. Revisar els tracks de les curses de febrer en avant, quan Andreu ho demane o en la tasca dels dilluns.
- **Repositori**. Té un `LICENSE` amb tots els drets reservats. Git usa el correu `noreply` de GitHub en la configuració global d’este ordinador; els commits antics conserven el correu personal.
- **Verificació**. Han passat les 67 proves i la compilació amb 93 fitxes. El recompte visible depén de la data i dels filtres. S’han comprovat les rutes dels dos fitxers importats per Claude Code, però no s’ha provat la càrrega dins de l’assistent.
- **Permisos de les fonts**. El seguiment està en `docs/permisos-fonts-correus.txt`, exclòs de Git. Conserva’l en privat si canvies d’ordinador. Si falta, comprova amb Andreu qualsevol autorització abans de donar-la per concedida. Instagram continua ajornat.
- **Automatitzacions**. S’ha revisat la configuració del repositori. No s’ha verificat l’última execució en producció ni s’han migrat tasques personals dels assistents.

En el pròxim relleu, substituïx els punts resolts i deixa la data, les decisions que continuen vigents, les comprovacions fetes i el següent pas concret. Si una tasca queda a mitges, indica els fitxers afectats i si els canvis estan només en local, en Git o publicats.

## Reprendre el treball

El recordatori setmanal de tracks de Codex s’ha eliminat a petició d’Andreu. Ara hi ha una tasca programada en Claude Code (`correr-a-prop-tracks-setmanal`), els dilluns a les 10.30, que aplica el protocol d’AGENTS.md sense editar ni publicar. També es pot iniciar manualment amb «revisa els tracks».

1. Obri l’arrel de `AndreuJG/web_carreres`. Revisa `git status --short --branch`, `git diff --stat`, `git diff --cached --stat` i `git log -5 --oneline`. Evita que dos assistents editen els mateixos fitxers alhora.
2. Si cal treballar sobre el catàleg actual, actualitza la referència amb `git fetch origin` i compara `git diff HEAD origin/main -- data` amb `git diff HEAD -- data`. Revisa també `git diff origin/main -- data/races.json`. Conserva les aportacions manuals per identificador, modalitat i edició. Evita reemplaçar el JSON complet amb una còpia antiga.
3. Usa Node.js 22 o superior (24 en GitHub Actions). En una instal·lació nova executa `npm ci`. Amb `npm run dev`, obri [la web local](http://127.0.0.1:4173/) i [la versió en castellà](http://127.0.0.1:4173/?lang=es). El servidor local no reproduïx les funcions de Vercel.
4. Per a canvis funcionals executa `npm test` i `npm run build`. En la interfície comprova mòbil i escriptori, les dues llengües, els filtres i la coherència de llista, mapa i exportació. Si canvies el consentiment, prova també la compilació amb `VERCEL_ENV=production` i verifica que rebutjar o retirar el consentiment impedix l’analítica.

## On treballar

| Tasca | Fitxers i criteris |
| --- | --- |
| Agenda i filtres | `index.html`, `styles.css`, `app.js`, `lib/races.js` i `lib/municipalities.js`. El radi es calcula entre centres municipals. Les distàncies de cursa es combinen amb OR i els altres filtres amb AND. Una prova pot tindre diverses modalitats. |
| Idiomes i privacitat | `lib/i18n.js`, `lib/es.js`, `lib/es-pages.js`, `lib/consent.js`, `privacy.js` i `lib/map.js`. Revisa també ajuda, contacte i privacitat quan canvien textos o serveis. |
| Catàleg | `lib/catalog.js` carrega en producció el [JSON de main](https://raw.githubusercontent.com/AndreuJG/web_carreres/main/data/races.json). Si falla, compara la memòria cau i la còpia empaquetada. En local es treballa amb `data/races.json`. |
| Fonts i recorreguts | En `scripts/sync/`, consulta `sources.mjs` per als calendaris i fitxes, `parsers.mjs` per a l’extracció, `core.mjs` per a la fusió, `overrides.json` per a correccions condicionals i `routes.mjs` per a recorreguts. Revisa `routePending` en `reports/sync.json` si està disponible. Per a «revisa els tracks», aplica el protocol complet d’AGENTS.md. |
| Fitxers públics | `scripts/serve.mjs` i `scripts/build.mjs` mantenen llistes separades. Revisa les dues en afegir recursos. `dist/` es regenera. El formulari depén de `api/contact.js` i de la configuració de producció. |

## Què s’executa fora dels assistents

- [GitHub Actions](https://github.com/AndreuJG/web_carreres/actions) programa `update-races.yml` a les 05.17 UTC. També pot arrancar manualment o per canvis en determinats fitxers de `main`. El publicador actualitza els dos JSON de dades. Tant `npm run sync:preview` com `npm run sync` consulten fonts reals. Per a provar lectors sense consultar-les, usa les proves de `tests/` amb les mostres locals.
- `telegram.yml` es pot activar després d’una actualització satisfactòria i cada hora al minut 17. El codi de `scripts/telegram/` consulta l’estat de lliurament de la branca `telegram-state`. Per a revisar el text usa el mode `preview`. El mode `test` pot enviar missatges. Davant d’un lliurament incert, comprova el canal abans de plantejar un reintent.
- El [projecte de producció](https://carreresprop.vercel.app) ja existix. `vercel.json` programa `api/cron-morning.js` i `api/cron-check.js` a les 09.00 i 11.00 UTC. `lib/telegram-cron.js` comprova l’estat i pot activar els fluxos de GitHub. Per a diagnosticar, consulta [l’estat de Telegram](https://carreresprop.vercel.app/api/telegram-status) i els registres d’Actions. No crides els disparadors per a comprovar l’estat.

Consulta [AUTOMATITZACIO.md](../AUTOMATITZACIO.md) per als límits de cada font, les fallades i la configuració. [REVISIO.md](../REVISIO.md), [PLAN.md](../PLAN.md) i els recomptes inicials del [README](../README.md) documenten etapes anteriors. Per a conéixer l’estat actual contrasta’ls amb el codi, els fluxos i les dades vigents.
