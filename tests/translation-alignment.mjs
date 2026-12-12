// node tests/translation-alignment.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLexicon, pairScore, createPairScorer, alignSeq } from '../src/samguk-data.js';

const lookup = JSON.parse(readFileSync(new URL('../data/glossary.lookup.json', import.meta.url)));
const lex = buildLexicon({ lookup });
const ko = ['관도로 가라.', '관도 북쪽', '오장이 보고했다.', '오장 주태', '오장이 함께 나서면?', '유비(劉備)가 답했다.', '같은 글', ''];
const zh = ['走官道。', '官渡以北', '伍长来报。', '吴将周泰', '五將齊出？', '刘备答道。', '같은 글', '비슷한 글', ''];
const score = createPairScorer(lex);
for (const a of ko) for (const b of zh) for (const p of [0, 0.25, 1]) {
  assert.equal(score(a, b, p, 0.2), pairScore(lex, a, b, p, 0.2));
}
assert.equal(score('', '走官道。'), 0);
assert.equal(score('같은 글', '같은글'), 1);
assert.ok(score('관도로 가라.', '走官道。', 0, 0) > score('관도로 가라.', '走官道。', 0, 1));

const align = fn => alignSeq(ko.length, zh.length,
  (i, j) => fn(ko[i], zh[j], i / ko.length, j / zh.length),
  (i, j) => fn(ko[i] + ' ' + ko[i + 1], zh[j], i / ko.length, j / zh.length),
  (i, j) => fn(ko[i], zh[j] + zh[j + 1], i / ko.length, j / zh.length));
assert.deepEqual(align(score), align((...args) => pairScore(lex, ...args)));

// 한 대조 안에서 같은 원문은 한 번만 찾고, 새 대조는 같은 문장도 다시 찾는다.
let reads = 0;
const counted = { ...lex, hanIndex: { get(key) { reads++; return lex.hanIndex.get(key); } } };
const compare = createPairScorer(counted);
compare(ko[0], zh[0]);
const first = reads;
assert.ok(first > 0);
for (const k of ko) compare(k, zh[0]);
assert.equal(reads, first);
createPairScorer(counted)(ko[0], zh[0]);
assert.equal(reads, first * 2);
console.log('PASS alignment, position, split lines and per-message lookup reuse');
