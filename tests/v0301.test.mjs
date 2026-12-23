import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
test('attendance settings derives categories from text, not pending structured award renames',()=>{
 const source=readFileSync(new URL('../app/workspace-settings.js',import.meta.url),'utf8');
 const expression=source.match(/<AttendanceSettings event=\{\{\.\.\.event,categories:(.*?),inviter_label:title\}\}/)?.[1];
 assert.ok(expression,'AttendanceSettings categories expression found');
 const categories=Function('catText','renames','return ('+expression+')')('Guest\n VIP \n\n', [{corps:'NPCC',kind:'teams',from:'NDP 2024',to:'National Day Parade 2024'}]);
 assert.deepEqual(categories,['Guest','VIP']);
 assert.match(source,/awardRenames:renames\}/,'structured rename objects sent only on save');
});
