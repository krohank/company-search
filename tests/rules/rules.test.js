// Tries to break into the database, using the real rules on a pretend Firebase.
// Run with: npm run test:rules
import test, { before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, deleteField, getDocs, collection,
} from 'firebase/firestore';

const NUMBER = 'U16488TG1997PTC100685';
const numbers = (count) => Object.fromEntries(Array.from({ length: count },
  (_, i) => [`U16488TG1997PTC${String(i).padStart(6, '0')}`, { name: 'Manthan Logistics Private Limited', note: 'x'.repeat(500), savedAt: '2026-12-26T06:00:00.000Z' }]));
let env;
let asha; // signed in as Asha
let ravi; // signed in as Ravi
let nobody; // not signed in

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-company-search',
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  });
  asha = env.authenticatedContext('asha').firestore();
  ravi = env.authenticatedContext('ravi').firestore();
  nobody = env.unauthenticatedContext().firestore();
});
beforeEach(() => env.clearFirestore());
after(() => env.cleanup());

const save = (db, uid, saved) => setDoc(doc(db, 'companySearch', uid), { saved }, { merge: true });

test('you can save, change a note, remove, and read your own list', async () => {
  await assertSucceeds(getDoc(doc(asha, 'companySearch/asha'))); // before anything is saved
  await assertSucceeds(save(asha, 'asha', { [NUMBER]: { name: 'A', note: '', savedAt: 'now' } }));
  await assertSucceeds(save(asha, 'asha', { [NUMBER]: { name: 'A', note: 'Invoice 42', savedAt: 'now' } }));
  await assertSucceeds(getDoc(doc(asha, 'companySearch/asha')));
  await assertSucceeds(updateDoc(doc(asha, 'companySearch/asha'), { [`saved.${NUMBER}`]: deleteField() }));
  await assertSucceeds(deleteDoc(doc(asha, 'companySearch/asha')));
});

test('nobody else can read, change or delete it', async () => {
  await save(asha, 'asha', { [NUMBER]: { note: 'private' } });
  for (const stranger of [ravi, nobody]) {
    await assertFails(getDoc(doc(stranger, 'companySearch/asha')));
    await assertFails(save(stranger, 'asha', { [NUMBER]: { note: 'changed' } }));
    await assertFails(deleteDoc(doc(stranger, 'companySearch/asha')));
    await assertFails(getDocs(collection(stranger, 'companySearch')));
  }
});

test('nobody can list everyone, not even when signed in', () => assertFails(getDocs(collection(asha, 'companySearch'))));

test('only saved companies can be stored', async () => {
  const mine = doc(asha, 'companySearch/asha');
  await assertFails(setDoc(mine, { saved: {}, isAdmin: true }));
  await assertFails(setDoc(mine, { saved: 'text' }));
  await assertFails(setDoc(mine, { other: {} }));
  await assertFails(save(asha, 'asha', { 'not a company number': { note: '' } }));
  await assertFails(save(asha, 'asha', { [NUMBER]: { note: '' }, junk: { note: '' } }));
  await assertSucceeds(setDoc(mine, { saved: {} }));
});

test('500 companies fit, 501 do not', async () => {
  await assertSucceeds(save(asha, 'asha', numbers(500)));
  await assertFails(save(asha, 'asha', { [NUMBER]: { note: '' } }));
});

test('every other part of the database is closed', async () => {
  for (const db of [asha, nobody]) {
    await assertFails(setDoc(doc(db, 'anything/else'), { a: 1 }));
    await assertFails(getDoc(doc(db, 'companies/1')));
    await assertFails(getDoc(doc(db, 'invoices/1')));
    await assertFails(getDocs(collection(db, 'invoices')));
    await assertFails(setDoc(doc(db, 'companySearch/asha/more/1'), { a: 1 }));
  }
});
