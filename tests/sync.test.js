import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {clean,parseDay,parseTime,distancesFrom,notRunning,candidateDecision,createTownResolver,mergeCandidates,mergeRouteLinks,sameRace,pageWithdrawn} from '../scripts/sync/core.mjs';
import {cronoEdition,sportDetail,multiDetail} from '../scripts/sync/parsers.mjs';
import {discover,seedLinks,SOURCE_DEFINITIONS} from '../scripts/sync/sources.mjs';
import {createClient} from '../scripts/sync/http.mjs';
import {validateCatalog} from '../scripts/sync/validate.mjs';
import {loadCatalog} from '../lib/catalog.js';

const catalog=JSON.parse(await readFile(new URL('./fixtures/catalog-2026-11-08.json',import.meta.url),'utf8'));
const day='2026-11-09',stamp='2026-11-09T05:17:00Z';
const race=catalog.races.find(r=>r.id==='catarroja-2026');
const observation={...race,sourceId:'cronorunner'};

test('dates ISO amb T, dates valencianes i dates impossibles',()=>{
 assert.equal(parseDay('2026-11-14T00:00:00.000Z'),'2026-11-14');
 assert.equal(parseDay('diumenge 25 d’abril de 2027'),'2027-04-25');
 assert.equal(parseDay('24 d\'octubre 2027'),'2027-10-24');
 assert.equal(parseDay('30 desembre 2026'),'2026-12-30');
 assert.equal(parseDay('31/02/2027'),null);
 assert.equal(parseDay('Inscripciones abiertas'),null);
 assert.equal(parseTime('2026-11-15T09:30:00.000Z'),'09:30');
});
test('distàncies: decimals, metres i mitja; exclou caminades i dorsal zero',()=>{
 assert.deepEqual(distancesFrom('21,1 km / 5K / 300 m'),[0.3,5,21.1]);
 assert.deepEqual(distancesFrom('5.000 metros'),[5]);
 assert.deepEqual(distancesFrom('Media Maratón'),[21.0975]);
 for(const name of ['CAMINATA','MARCHA','Dorsal 0','senderista','Marxa nòrdica','OCR'])assert(notRunning(name));
 assert(!notRunning('Carrera de muntanya'));
});
test('Cronorunner: hores locals publicades i modalitats, sense marxa ni dorsal zero',()=>{
 const parsed=cronoEdition({name:'Carrera Lusitania',eventDate:'2027-02-07T00:00:00.000Z',location:'Marines',status:'published',races:[
  {name:'TRAIL',raceType:'trail',status:'published',distanceMeters:21000,startDate:'2027-02-07T09:00:00.000Z'},
  {name:'SPRINTRAIL',raceType:'running',status:'published',distanceMeters:15000,startDate:'2027-02-07T09:15:00.000Z'},
  {name:'TRAIL INICIACIÓN',raceType:'other',status:'published',distanceMeters:10500,startDate:'2027-02-07T09:30:00.000Z'},
  {name:'MARCHA',raceType:'walk',status:'published',distanceMeters:10500,startDate:'2027-02-07T09:30:00.000Z'},
  {name:'DORSAL CERO',raceType:'other',status:'published',distanceMeters:0}
 ]});
 assert.equal(parsed.date,'2027-02-07');assert.equal(parsed.time,'09:00');
 assert.deepEqual(parsed.distances,[10.5,15,21]);assert(!parsed.note.includes('MARCHA'));
});
test('Sportmaniacs: no confon la data d’inscripció amb la carrera ni inclou caminades',()=>{
 const cards=[['MARATON','08:00',40],['TRAIL','09:00',19],['SPRINT','09:02',12],['CAMINATA','09:03',12]].map(([name,time,distance])=>`<div class="event-card"><h2 class="event-title">${name}<div class="extra-info"><span class="event-time">15/11/2026 ${time}</span><span class="event-distance">${distance}km</span></div></h2></div>`).join('');
 const html=`<script type="application/ld+json">${JSON.stringify({'@type':'SportsEvent',name:'XI TRAIL NAVARRES',startDate:'2026-11-15',location:{address:{addressLocality:'Navarrés'}}})}</script><p>Inscripciones hasta 11/11/2026</p><section id="registrations">${cards}</section>`;
 const parsed=sportDetail(html,'https://sportmaniacs.com/es/races/trail-navarres');
 assert.equal(parsed.date,'2026-11-15');assert.equal(parsed.time,'08:00');assert.deepEqual(parsed.distances,[12,19,40]);
 assert.throws(()=>sportDetail('<h1>Forbidden</h1>','https://sportmaniacs.com/es/races/failed'));
});
test('Multiesport: interpreta la llista 11, 21Km sense convertir-la en 11,21',()=>{
 const html='<h1>Trail Llíria</h1>'+['Fecha: 22/11/2026','Hora: 09:00','Km: 11, 21Km','Población: Llíria','Disciplina: Trail'].map(x=>`<div class="jet-listing-dynamic-field__content">${x}</div>`).join('');
 assert.deepEqual(multiDetail(html,'https://multiesport.es/event/lliria/').distances,[11,21]);
});
test('paginació Sportmaniacs: recorre les futures i para en les dates passades',async()=>{
 const calls=[];
 const card=date=>`<a class="raceCard" href="/es/races/test-${date}"><h3 class="card-title">10K</h3><div class="card-footer"><time datetime="${date}">${date}</time> Valencia</div></a>`;
 const request=async url=>{calls.push(url);return{text:url.includes('page=1')?card('2027-01-10'):card('2026-11-08')}};
 const result=await discover(SOURCE_DEFINITIONS.find(s=>s.id==='sportmaniacs'),request,day);
 assert.equal(calls.length,4);assert.equal(result.items.length,1);
});
test('VCR conserva les fitxes futures i redescobrix una URL d’una edició passada si torna al calendari',async()=>{
 const source=SOURCE_DEFINITIONS.find(s=>s.id==='vcr');
 const miniUrl=`${source.base}/evento/mini-maraton-valencia-msc/`;
 const futureUrl=`${source.base}/evento/10k-valencia/`;
 const races=[
  {id:'mini-2026',url:miniUrl,name:'Mini Marató València MSC',date:'2026-12-05',sources:[]},
  {id:'10k-2027',url:futureUrl,name:'10K València',date:'2027-01-10',sources:[]}
 ];
 const today='2026-12-08';
 assert.deepEqual(seedLinks(source,{races},today).map(item=>item.url),[futureUrl]);
 const published={ '@type':'SportsEvent',name:'Mini Marató València MSC',startDate:'2027-12-04',url:miniUrl};
 const html=`<script type="application/ld+json">${JSON.stringify(published)}</script>`;
 const result=await discover(source,async()=>({text:html}),today);
 assert.equal(result.items.find(item=>item.url===miniUrl)?.date,'2027-12-04');
});
test('geografia: Tabernas d’Almeria no és Tavernes; desconegudes no s’inferixen de «carrera»',async()=>{
 const gazetteer=JSON.parse(await readFile(new URL('../scripts/sync/towns.json',import.meta.url),'utf8'));
 const resolve=createTownResolver(gazetteer,catalog);
 assert(resolve('Tabernas','Carrera del desierto de Tabernas').lat<38);
 assert.equal(resolve('Poble inventat','Carrera solidària del poble'),null);
 assert.equal(resolve('Valencia','Sant Silvestre Trail Barx').name,'Barx');
 assert.equal(resolve('Puçol','Trail').name,'Puçol');
 const ambiguous=createTownResolver({towns:[{name:'Lloc A',lat:39.4,lon:-.4,aliases:['Nom repetit']},{name:'Lloc B',lat:40.4,lon:-.4,aliases:['Nom repetit']}]},{races:[]});
 assert.equal(ambiguous('Nom repetit','10K'),null);
});
test('fusió: una font buida o fallida conserva totes les carreres bones',()=>{
 const merged=mergeCandidates(catalog,[],day,stamp);
 assert.deepEqual(merged.data.races,catalog.races);assert.deepEqual(merged.changes,[]);
});
test('fusió: primera lectura preserva correccions manuals; un canvi posterior actualitza sense duplicar',()=>{
 const first=mergeCandidates(catalog,[observation],day,stamp).data;
 const second=mergeCandidates(first,[{...observation,date:'2026-11-21',time:'09:15'}],day,'2026-11-10T05:17:00Z');
 assert.equal(second.data.races.length,catalog.races.length);
 assert.equal(second.data.races.find(r=>r.id===race.id).date,'2026-11-21');
 assert.equal(second.data.races.find(r=>r.id===race.id).time,'09:15');
 assert(second.data.races.find(r=>r.id===race.id).automaticNote);
 assert.deepEqual(second.changes[0].fields,['date','time']);
});
test('un ajornament conegut en la primera consulta s’incorpora i els ajustos bloquejats es respecten',()=>{
 const seeded=structuredClone(catalog);const old=seeded.races.find(r=>r.id===race.id);
 old.automation={lockedFields:['distances'],observations:{cronorunner:{date:old.date,time:old.time,distances:old.distances}}};
 const merged=mergeCandidates(seeded,[{...observation,date:'2026-11-21',distances:[12]}],day,stamp);
 assert.deepEqual(merged.data.races.find(r=>r.id===race.id).distances,[10]);
 assert.equal(merged.data.races.find(r=>r.id===race.id).date,'2026-11-21');
});
test('deduplicació entre fonts amb accents i variants del nom',()=>{
 assert(sameRace({name:'Bimbo Valencia Breakfast Run',town:'València',date:day,distances:[5]},{name:'Bimbo València Breakfast Run 2026',town:'València',date:day,distances:[5.4]}));
 assert(!sameRace({...race},{...race,date:'2027-11-14'}));
});
test('una URL reutilitzada l’any següent crea una nova edició sense moure la carrera antiga',()=>{
 const next={...observation,date:'2027-11-14'};
 const merged=mergeCandidates(catalog,[next],'2026-11-15',stamp);
 assert.equal(merged.data.races.find(r=>r.id===race.id).date,'2026-11-14');
 assert.equal(merged.data.races.length,catalog.races.length+1);
 assert.equal(merged.data.races.at(-1).sources[0].label,'Cronorunner · convocatòria');
 assert.equal(mergeCandidates(catalog,[{...observation,url:'https://inscripciones.cronorunner.com/nova-fitxa'}],day,stamp).data.races.find(r=>r.id===race.id).sources.at(-1).label,'Cronorunner · lectura automàtica');
 assert.equal(mergeCandidates(merged.data,[next],'2026-11-15',stamp).data.races.length,merged.data.races.length);
});
test('una convocatòria cancel·lada explícitament es retira, una dada incompleta no',()=>{
 const incomplete=mergeCandidates(catalog,[{...observation,distances:[]}],day,stamp);assert(incomplete.data.races.some(r=>r.id===race.id));
 const cancelled=mergeCandidates(catalog,[{...observation,cancelled:true}],day,stamp);assert(!cancelled.data.races.some(r=>r.id===race.id));
 assert.equal(candidateDecision({...observation,lat:40.5},catalog.origin,day),'Fora del radi');
});
test('client HTTP: un 403 no és una llista buida i no es consulten hosts aliens',async()=>{
 let calls=0;const request=createClient({fetchImpl:async()=>{calls++;return new Response('Forbidden',{status:403})},retries:0});
 await assert.rejects(request('https://sportmaniacs.com/es/races'),/HTTP 403/);assert.equal(calls,1);
 await assert.rejects(request('https://example.com/private'),/Font no autoritzada/);
});
test('carrega el catàleg viu i conserva una còpia vàlida si la xarxa falla',async()=>{
 const values=new Map(),storage={setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k)};
 const remote={...catalog,sync:{checkedAt:stamp}};
 const online=await loadCatalog({localUrl:'local',remoteUrl:'remote',storage,fetchImpl:async()=>({ok:true,json:async()=>remote})});
 assert.equal(online.mode,'live');
 const offline=await loadCatalog({localUrl:'local',remoteUrl:'remote',storage,fetchImpl:async url=>{if(url==='remote')throw Error('offline');return{ok:true,json:async()=>catalog}}});
 assert.equal(offline.mode,'cached');assert.equal(offline.data.sync.checkedAt,stamp);
});
test('un JSON remot invàlid no substituïx el catàleg de reserva',async()=>{
 const result=await loadCatalog({localUrl:'local',remoteUrl:'remote',fetchImpl:async url=>({ok:true,json:async()=>url==='remote'?{races:[]}:catalog})});
 assert.equal(result.mode,'bundled');assert.equal(result.data.races.length,46);
});
test('el catàleg de producció continua complint l’esquema després de qualsevol sincronització',async()=>{
 const live=JSON.parse(await readFile(new URL('../data/races.json',import.meta.url),'utf8'));
 assert.equal(validateCatalog(live),live);
 assert.throws(()=>validateCatalog({...live,races:[]}));
});

test('una font amb dues fitxes de la mateixa cursa (10K i 5K) no esborra les distàncies de l’altra',async()=>{
 const {applyDistanceChange}=await import('../scripts/sync/core.mjs');
 const seeded=structuredClone(catalog);const target=seeded.races.find(r=>r.id===race.id);
 target.distances=[5,10];target.sources.push({label:'10K',url:'https://www.valenciaciudaddelrunning.com/evento/10k-valencia/'},{label:'5K',url:'https://www.valenciaciudaddelrunning.com/evento/5k-vamos/'});
 const tenK={...race,sourceId:'vcr',url:'https://www.valenciaciudaddelrunning.com/evento/10k-valencia/',distances:[10]};
 const fiveK={...race,sourceId:'vcr',url:'https://www.valenciaciudaddelrunning.com/evento/5k-vamos/',distances:[5]};
 let data=seeded;
 for(let i=0;i<3;i++)data=mergeCandidates(data,[tenK,fiveK],day,stamp).data;
 assert.deepEqual(data.races.find(r=>r.id===race.id).distances,[5,10]);
 // A real change on one page replaces only what that page published.
 data=mergeCandidates(data,[{...fiveK,distances:[6]}],day,stamp).data;
 assert.deepEqual(data.races.find(r=>r.id===race.id).distances,[6,10]);
 assert.deepEqual(applyDistanceChange([11.3,20],[11,21],[11,21]),[11.3,20]);
});
test('Cronorunner descarta donacions, dorsals solidaris i obsequis d’1 metre',()=>{
 const edition=races=>({name:'Sant Silvestre',eventDate:'2026-12-31T00:00:00.000Z',location:'Alginet',status:'published',races});
 const parsed=cronoEdition(edition([
  {name:'5k',raceType:'running',status:'published',distanceMeters:5000,startDate:'2026-12-31T18:00:00.000Z'},
  {name:'DONACIÓ',raceType:'other',status:'published',distanceMeters:1,startDate:'2026-12-31T18:00:00.000Z'},
  {name:'DORSAL SOLIDARIO',raceType:'other',status:'published',distanceMeters:1}
 ]));
 assert.deepEqual(parsed.distances,[5]);
 const gala=cronoEdition(edition([{name:'Talla obsequio (SOLO PARA FINISHERS))',raceType:'other',status:'published',distanceMeters:1}]));
 assert.equal(gala.excluded,true);
});
test('abonaments de circuit amb numeral davant i mitges marató en castellà',()=>{
 assert.equal(candidateDecision({...observation,name:'22º CIRCUIT DE CARRERES CAIXA POPULAR CIUTAT DE VALÈNCIA',date:'2026-11-20'},catalog.origin,day),'Modalitat exclosa o abonament de circuit');
 assert.notEqual(candidateDecision({...observation,name:'XVII Volta a Peu de les Falles – Circuit de Carreres Caixa Popular',date:'2026-11-20'},catalog.origin,day),'Modalitat exclosa o abonament de circuit');
 assert.deepEqual(distancesFrom('Medio Maratón Valencia 2027'),[21.0975]);
 assert(sameRace({name:'Medio Maratón Valencia 2027',town:'València',date:day,distances:[21.0975]},{name:'Mitja Marató València Trinidad Alfonso',town:'València',date:day,distances:[21.0975]}));
});
test('FDM: la distància del recorregut en valencià preval sobre mencions a la Mitja i la Marató',async()=>{
 const {fdmDetail}=await import('../scripts/sync/parsers.mjs');
 const html=`<h1>15K Nocturna València Gana Energía 2027</h1><div class="entry-content"><header>dissabte 25 de setembre 2027 · 22:30</header><div class="desc"><p>Distància del recorregut: 15K homologada. És una carrera complementària per a carreres de major distància com la Mitja Marató i la Marató València.</p></div></div>`;
 assert.deepEqual(fdmDetail(html,'https://www.fdmvalencia.es/eventos/15k-nocturna-valencia-gana-energia-2027/').distances,[15]);
 const marathon=`<h1>Maratón València 2027</h1><div class="entry-content"><header>5 de desembre 2027 · 08:15</header><div class="desc"><p>La carrera més ràpida.</p></div></div>`;
 assert.deepEqual(fdmDetail(marathon,'https://www.fdmvalencia.es/eventos/maraton-2027/').distances,[42.195]);
});
test('un míting d’atletisme en pista no és una carrera popular encara que porte «Maratón» en el nom',()=>{
 assert(notRunning('Meeting Maratón València 2027'));
 assert.equal(candidateDecision({...observation,name:'Meeting Maratón València 2027',sport:'Meeting Maratón València 2027',date:'2026-11-20'},catalog.origin,day),'Modalitat exclosa o abonament de circuit');
});

test('una fitxa només compta com a retirada amb un 404 i un calendari llegit bé que ja no la inclou',()=>{
 const item={url:'https://multiesport.es/event/a/',existingId:'a'},missing=Error('HTTP 404 en multiesport.es/event/a/');
 const calendar={items:[{url:'https://multiesport.es/event/b/'}],errors:[]};
 assert(pageWithdrawn(missing,item,calendar));
 assert(!pageWithdrawn(Error('HTTP 403 en multiesport.es/event/a/'),item,calendar));
 assert(!pageWithdrawn(Error('fetch failed'),item,calendar));
 assert(!pageWithdrawn(missing,item,{items:[],errors:[]}));
 assert(!pageWithdrawn(missing,item,{...calendar,errors:['calendari incomplet']}));
 assert(!pageWithdrawn(missing,item,{items:[{url:item.url}],errors:[]}));
 assert(!pageWithdrawn(missing,{url:item.url},calendar));
});
test('una cursa amb la fitxa retirada s’amaga al tercer dia i torna quan es republica',()=>{
 const seeded=structuredClone(catalog),target=seeded.races.find(r=>r.id===race.id);
 target.sources=[{label:'Cronorunner',url:race.url}];
 const get=result=>result.data.races.find(r=>r.id===race.id);
 const run=(data,today,candidates=[],gone=[race.url])=>mergeCandidates(data,candidates,today,stamp,gone);
 let result=run(seeded,'2026-11-09');
 result=run(result.data,'2026-11-09');
 assert.deepEqual(get(result).withdrawal,{days:['2026-11-09']});
 result=run(result.data,'2026-11-10');
 assert.equal(get(result).withdrawal.hiddenAt,undefined);
 // Reading the page again before the third day starts the count over.
 assert.equal(get(run(result.data,'2026-11-11',[observation],[])).withdrawal,undefined);
 // An inconclusive day neither counts nor resets.
 result=run(result.data,'2026-11-11',[],[]);
 assert.equal(get(result).withdrawal.days.length,2);
 result=run(result.data,'2026-11-12');
 assert.equal(get(result).withdrawal.hiddenAt,'2026-11-12');
 assert.deepEqual(result.changes,[{kind:'hidden',id:race.id}]);
 validateCatalog(result.data);
 const back=run(result.data,'2026-11-13',[observation],[]);
 assert.equal(get(back).withdrawal,undefined);
 assert.deepEqual(back.changes.map(c=>c.kind),['restored']);
 // Republished at another address: same race, with the dead link replaced.
 const url='https://inscripciones.cronorunner.com/evento/nova-adreca';
 const moved=run(result.data,'2026-11-13',[{...observation,url}]);
 assert.equal(moved.data.races.length,seeded.races.length);
 assert.equal(get(moved).url,url);
 assert.deepEqual(get(moved).sources.map(s=>s.url),[url]);
});
test('els textos amb entitats HTML es netegen sense comptar com a canvi',()=>{
 assert.equal(clean('Passeig de l&#039;Albereda'),"Passeig de l'Albereda");
 assert.equal(clean('Passeig de l&amp;#039;Albereda &amp; port'),"Passeig de l'Albereda & port");
 assert.equal(clean('Pla&ccedil;a &Agrave; &desconegut;'),'Plaça À &desconegut;');
 const seeded=structuredClone(catalog),target=seeded.races.find(r=>r.id===race.id);
 const url='https://inscripciones.cronorunner.com/evento/prova';
 Object.assign(target,{verification:'automatic',location:'Carrer de l&#039;Horta',url,sources:[{label:'Cronorunner',url}]});
 const first=mergeCandidates(seeded,[{...observation,url,location:clean('Carrer de l&#039;Horta')}],day,stamp);
 first.data.races.find(r=>r.id===race.id).automation.observations['cronorunner '+url].location='Carrer de l&#039;Horta';
 const next=mergeCandidates(first.data,[{...observation,url,location:clean('Carrer de l&#039;Horta')}],day,stamp);
 assert.deepEqual(next.changes,[]);
 assert(!JSON.stringify(next.data).includes('&#039;'));
});
test('un recorregut que obri una pàgina del PDF no es duplica',()=>{
 const target={id:'x',name:'X',date:'2027-01-10',routes:[{url:'https://example.org/reglament.pdf#page=5'}]};
 const link={url:'https://example.org/reglament.pdf',label:'Recorregut 2027 5 km',kind:'pdf',years:['2027'],marked:true,sourceUrl:'https://example.org/'};
 assert.deepEqual(mergeRouteLinks(target,{date:'2027-01-10',distances:[5],routeLinks:[link]}),[]);
 assert.equal(target.routes.length,1);
});
test('una cursa amb un altre enllaç vigent no s’amaga',()=>{
 const seeded=structuredClone(catalog),target=seeded.races.find(r=>r.id===race.id);
 target.sources=[{label:'Cronorunner',url:race.url},{label:'Organització',url:'https://example.org/cursa'}];
 const {data}=mergeCandidates(seeded,[],day,stamp,[race.url]);
 assert.equal(data.races.find(r=>r.id===race.id).withdrawal,undefined);
});

test('RunCáncer sense temporada no és un error, però un canvi de format sí', async () => {
  const def = SOURCE_DEFINITIONS.find(source => source.id === 'runcancer');
  const read = html => discover(def, async () => ({text: html}), '2026-12-28');
  const list = body => `<div id="evcal_list" class="eventon_events_list">${body}</div>`;
  const none = '<div class="eventon_list_event no_events"><p class="no_events">No Events</p></div>';
  assert.deepEqual(await read(list(none)), {items: [], errors: []});
  const changed = /buit o canviat/;
  await assert.rejects(read('<main>Carreres</main>'), changed);
  await assert.rejects(read(list('')), changed);
  await assert.rejects(read(list('<div class="eventon_list_event">Alcàsser</div>')), changed);
  await assert.rejects(discover({...def, id: 'vcr'}, async () => ({text: list(none)}), '2026-12-28'), changed);
});
