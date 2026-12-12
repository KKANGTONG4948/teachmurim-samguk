// node tests/partial-occupation.mjs
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createMap} from '../src/occupation.js';
import {occupationGroups} from '../src/mapdraw.js';

const board = createMap(JSON.parse(readFileSync(new URL('../data/strongholds.json', import.meta.url))));
const region = board.regions.get('기주');
const ids = region.zones.map(z => z.id);
const base = new Map(ids.map(id => [id, '원소']));
const quote = '公孙瓒已经夺取冀州的一半。';
const unknown = '没有人知道另一半现由谁控制。';
const segments = new Map([[12,{text:quote}],[13,{text:quote+unknown}]]);
const partial = {at:12,type:'일부',place:'기주',ruler:'공손찬',quote};
const event = overrides => board.event({...partial,...overrides},segments);
const silent = event({});
const explicit = event({at:13,restUnknownQuote:unknown});
const old = {at:12,type:'일부',ruler:'공손찬',ids,quote};
const view = (records, at=Infinity, owners=base) => {
  const cells = board.state(owners, records, at);
  return {groups:occupationGroups(region,cells),line:board.digest(cells).split('\n').find(s=>s.startsWith('기주 '))};
};
const split = [{zones:region.zones,owners:['원소','공손찬'],partial:true,hatch:false}];
const hatch = [{zones:region.zones,owners:['공손찬'],partial:true,hatch:true}];

// No statement about the remainder, including old saves and bad evidence.
assert.deepEqual(silent,old);
for (const rec of [silent,old,event({restUnknownQuote:unknown}),event({restUnknownQuote:true}),
                   event({at:13,restUnknownQuote:'这句话不在原文中。'})]) {
  assert.deepEqual(view([rec]).groups,split);
  assert.match(view([rec]).line,/원소.*공손찬/);
}
assert.deepEqual(view([silent],12,new Map()).groups,hatch);
assert.equal(explicit.restUnknownQuote,unknown);
const log = [silent,explicit];
assert.deepEqual(view(log,12).groups,split);
assert.deepEqual(view(JSON.parse(JSON.stringify(log))).groups,hatch);
assert.match(view(log).line,/미상.*공손찬/);
assert.doesNotMatch(view(log).line,/원소/);
const newBase = new Map(ids.map(id=>[id,'조조']));
assert.deepEqual(view(log,20,newBase).groups,hatch);
const previous = {at:11,type:'점령',ruler:'유비',ids,manual:true};
assert.deepEqual(view([previous,silent]).groups[0].owners,['유비','공손찬']);
assert.deepEqual(view([previous,explicit]).groups,hatch);
assert.deepEqual(view([{...old,ruler:'유비'},explicit]).groups,hatch);
const later = {at:14,type:'일부',ruler:'유비',ids};
assert.deepEqual(view([...log,later]).groups[0].owners,['공손찬','유비']);
assert.doesNotMatch(view([...log,later]).line,/원소/);
const capture = {at:13,type:'점령',ruler:'손책',ids:ids.slice(0,1),manual:true};
const after = view([capture,explicit]).groups;
assert.deepEqual(after.find(g=>!g.partial).owners,['손책']);
assert.equal(after.find(g=>g.hatch).zones.length,ids.length-1);
assert.equal(view([...log,{...capture,at:15,ids}]).line,'기주 손책:전역');
assert.equal(view([...log,{...old,at:15,type:'패배'}]).line,'기주 미상:전역');
const excluded = event({at:13,restUnknownQuote:unknown,except:[region.zones[0].name]});
assert.deepEqual(view([excluded]).groups.find(g=>!g.partial).owners,['원소']);
console.log('PASS silence, explicit unknown, exact evidence, old saves, later events, exceptions and manual edits');
