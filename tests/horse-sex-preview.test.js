import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {horseSex,horseSexLabel,horseSexTone,pedigreeSex} from '../src/horse-sex.js';
import {STEP_X,STEP_Y,fitCamera,CARD_W,CARD_H} from '../src/core.js';

const snapshot=JSON.parse(readFileSync(new URL('../data/horse-pedigree.v1.json',import.meta.url),'utf8'));

test('male and female labels are based on explicit parent roles, never name guessing',()=>{
 const known=pedigreeSex(snapshot),sires=new Set(snapshot.horses.map(h=>h.sire).filter(Boolean)),dams=new Set(snapshot.horses.map(h=>h.dam).filter(Boolean));
 assert.ok(known.size>=300);
 for(const id of sires)assert.equal(horseSex(id,snapshot),'male');
 for(const id of dams)assert.equal(horseSex(id,snapshot),'female');
 assert.equal(horseSexLabel('male'),'牡');
 assert.equal(horseSexLabel('female'),'牝');
 assert.equal(horseSexLabel('gelding'),'セ');
 assert.equal(horseSexLabel(null),'不明');
 assert.equal(horseSex('wind'),'female');
 assert.equal(horseSex('deep'),'male');
 assert.equal(horseSex('Q999999999999999',snapshot),null);
});

test('corrected animal-sex Wikidata claims plus JRA/JBIS eliminate unknown sex for all 991 source records',()=>{
 const unknown=snapshot.horses.filter(h=>!horseSex(h.id,snapshot));
 assert.deepEqual(unknown.map(h=>h.name),[]);
 assert.equal(horseSex('Q11321082',snapshot),'male'); // Tokai Teio: JRA
 assert.equal(horseSex('Q140512508',snapshot),'gelding'); // Bold Brian: JRA
 assert.equal(horseSex('Q140512523',snapshot),'gelding'); // Erimo Maxim: JBIS
 assert.equal(horseSexLabel(horseSex('Q140512523',snapshot)),'セ');
});

test('horse sex tone has stable accessible classes for all known sex categories',()=>{
 assert.equal(horseSexTone('male'),'sex-male');
 assert.equal(horseSexTone('female'),'sex-female');
 assert.equal(horseSexTone('gelding'),'sex-gelding');
 assert.equal(horseSexTone(null),'sex-unknown');
});
