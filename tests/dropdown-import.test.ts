import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suggestDropdownOption } from '../src/app/dropdown-import.ts';

const severity=['Unknown','Low','Medium','High','Critical'];

test('suggests complete enum values from labels and unambiguous descriptions',()=>{
  assert.equal(suggestDropdownOption('Medium: rigid plastic can crack',severity,true),'Medium');
  assert.equal(suggestDropdownOption('Medium: high impact is possible',severity,true),'Medium');
  assert.equal(suggestDropdownOption('The risk is high when stocked in winter',severity,true),'High');
  assert.equal(suggestDropdownOption('Cash on Delivery: collect upon arrival',['Cash on delivery','Prepaid']),'Cash on delivery');
  assert.equal(suggestDropdownOption('Use Standard+ (weekday deliveries)',['Standard+','Express']),'Standard+');
  assert.equal(suggestDropdownOption('Unstable supplier',['Stable']),undefined);
});

test('takes the higher value only for severity ranges and leaves uncertain values for review',()=>{
  assert.equal(suggestDropdownOption('Low/Medium',severity,true),'Medium');
  assert.equal(suggestDropdownOption('Risk is High or Critical because of the packaging',severity,true),'Critical');
  assert.equal(suggestDropdownOption('Low-to-Medium: supplier conditions vary',severity,true),'Medium');
  assert.equal(suggestDropdownOption('Low/Medium',severity),undefined);
  assert.equal(suggestDropdownOption('Low/Extreme',severity,true),undefined);
  assert.equal(suggestDropdownOption('Not approved by the manager',['Approved','Rejected']),undefined);
  assert.equal(suggestDropdownOption('Not very high',severity,true),undefined);
  assert.equal(suggestDropdownOption('Potentially high in transit but low in storage',severity,true),undefined);
  assert.equal(suggestDropdownOption('Not approved: investigator review',['Not Approved','Approved']),'Not Approved');
});
