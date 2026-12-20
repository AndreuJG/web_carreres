# Córrer a prop

Agenda estàtica en valencià de carreres futures a la província de València. Producció: https://carreresprop.vercel.app. Mantindre el projecte Vercel existent; no crear altres projectes.

## Continuïtat entre Codex i Claude Code

- En començar, llig `docs/context.md` si encara no està carregat i comprova `git status --short --branch`. Respecta els canvis previs, inclosos els fitxers sense seguiment. Respon a Andreu en valencià per defecte.
- Mantín les normes comunes ací. `CLAUDE.md` importa este fitxer i la guia de context. Quan canvien decisions, pendents o procediments, actualitza la guia en la mateixa sessió amb el que s’ha verificat i el que queda per fer. Evita copiar converses, correus o credencials.

## Regles del projecte

- HTML/CSS i mòduls JavaScript sense framework. `npm run build` prepara `dist`; el servidor local té una llista explícita de fitxers permesos.
- Valencià per defecte; castellà amb `?lang=es`. Traduccions en `lib/es.js` i `lib/es-pages.js`, gestió en `lib/i18n.js`. Conservar filtres i consentiment en canviar de llengua. Mantindre els noms oficials i identificar les notes del catàleg que es conserven en idioma original. No traduir identificadors ni valors de filtres.
- `data/races.json` és el catàleg. Els lectors són en `scripts/sync/`. No executar consultes reals a totes les fonts per verificar canvis de la interfície.
- Mantindre dates Europe/Madrid, finestra de demà fins a un any, àmbit provincial i filtres de 10/25/50 km o tota la província. Llista, mapa i exportació han d’usar les mateixes carreres filtrades.
- Les dades i tracks han de tindre procedència; no inventar dates ni presentar tracks antics com a actuals.
- Quan Andreu diga «revisa els tracks», consulta el catàleg actual i busca els tracks que falten de l’edició anunciada per a les modalitats de les curses futures, incloses les que ja tenen un track antic. Revisa primer les curses dels pròxims set dies. Comprova la fitxa oficial, l’organització i el reglament abans de buscar a Wikiloc o en altres fonts públiques. Verifica la cursa, la modalitat, el municipi, l’edició i l’enllaç. Dona el nom de la font i l’enllaç original, i indica si hi ha un GPX, TCX, FIT o només un plànol. Si només trobes un track verificat d’una edició anterior, indica’n l’any i proposa mostrar «Edició anterior · el recorregut pot haver canviat». Si no pots verificar que siga el recorregut de la cursa, deixa’l pendent. Presenta les noves troballes juntes i demana permís abans d’editar el catàleg o publicar.
- En tota publicació que reutilitze dades d’una font (web, Telegram i futurs canals), citar la font pel nom i incloure un enllaç a la fitxa original. Si no hi ha fitxa individual, enllaçar al calendari o web oficial de la font. Si es combinen fonts, identificar i enllaçar les que aporten les dades publicades.
- Els permisos de les fonts estan sol·licitats, no concedits per defecte. Seguiment en `docs/permisos-fonts-correus.txt`. Instagram queda ajornat fins que estiga preparat i hi haja permisos. No enviar missatges a tercers sense instrucció expressa.
- Analítica només després de consentiment afirmatiu vigent. Rebutjar ha de ser tan accessible com acceptar. Mapes externs només després d’activació informada. No afegir píxels, geolocalització ni dependències remotes automàtiques.
- No mostrar tokens ni secrets. No alterar l’automatització de Telegram per canvis visuals. No afirmar que una actualització equival a una sola petició.
- Executar `npm test` i `npm run build` per canvis funcionals. Comprovar també la compilació de producció si es modifica el consentiment. Verificar la interfície en mòbil i escriptori quan siga possible; informar dels límits de verificació.
- Per defecte, un agent és suficient. Delegar només tasques independents quan estiga autoritzat i aporten una millora concreta.
