import {coatByQid,coatByNameYear} from './horse-coat-data.js';

export const COAT_LABELS=Object.freeze({
 bay:'鹿毛','dark-bay':'黒鹿毛','blue-bay':'青鹿毛',black:'青毛',chestnut:'栗毛','dark-chestnut':'栃栗毛',grey:'芦毛',white:'白毛'
});
// Stage short IDs (e.g. "sunday") are not QIDs, so fall back to name + birth year.
export function horseCoat(person){
 if(!person)return null;
 const coat=coatByQid[person.id]||coatByNameYear[`${person.name}|${person.birthYear}`]||null;
 return COAT_LABELS[coat]?coat:null;
}
export function horseCoatTone(person){const coat=horseCoat(person);return coat?`coat-${coat}`:'';}
