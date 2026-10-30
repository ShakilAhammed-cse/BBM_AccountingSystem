import test from 'node:test';import assert from 'node:assert/strict';import {digits,money,totals,validDate} from '../src/lib/domain';
test('Bangla digits convert',()=>assert.equal(digits('১২৩৪৫'),'12345'));
test('money stores paisa',()=>{assert.equal(money('100'),10000);assert.equal(money('১০.৫০'),1050)});
test('profit totals',()=>assert.deepEqual(totals([{sale:1000,purchase:600,extra:100}]),{sale:1000,purchase:600,extra:100,profit:300}));
test('date validation',()=>assert.equal(validDate('২০২৬-১০-৩০'),'2026-10-30'));
