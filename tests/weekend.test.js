import test from 'node:test';
import assert from 'node:assert/strict';
import {weekendOf} from '../lib/races.js';
import {municipalities, townName, ofTown} from '../lib/municipalities.js';

test('el cap de setmana comença com a prompte demà', () => {
  assert.deepEqual(weekendOf('2026-12-25'), {from: '2026-12-26', to: '2026-12-27', isNext: false});
  assert.deepEqual(weekendOf('2026-12-21'), {from: '2026-12-26', to: '2026-12-27', isNext: false});
  assert.deepEqual(weekendOf('2026-12-26'), {from: '2026-12-27', to: '2026-12-27', isNext: false});
  assert.deepEqual(weekendOf('2026-12-27'), {from: '2027-01-02', to: '2027-01-03', isNext: true});
});
test('noms de poble llegibles, amb l’article i la preposició que toca', () => {
  const of = (name, language) => ofTown({name}, language).join('');
  assert.equal(of('Catarroja'), 'de Catarroja');
  assert.equal(of('Alzira'), 'd’Alzira');
  assert.equal(of("Eliana, l'"), 'de l’Eliana');
  assert.equal(of('Puig de Santa Maria, el'), 'del Puig de Santa Maria');
  assert.equal(of('Pobla Llarga, la'), 'de la Pobla Llarga');
  assert.equal(of('Puig de Santa Maria, el', 'es'), 'de El Puig de Santa Maria');
  assert.equal(of('Alzira', 'es'), 'de Alzira');
  assert.equal(townName({name: 'Sagunto/Sagunt'}), 'Sagunt');
  assert.equal(townName({name: 'Rafelbunyol/Rafelbuñol'}), 'Rafelbunyol');
  assert(municipalities.every(town => !/[,/]/.test(townName(town))));
});
