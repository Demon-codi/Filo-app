// CI exercises the boundary without a private schema, Docker or any push dependencies.
import assert from 'node:assert/strict';
import {captureEvents} from './replay.mjs';

const booking=[['customer','cancelled'],['customer','confirmed'],['owner','cancelled'],['owner','new_booking']];
const reminders=[['customer','appointment_reminder'],['owner','subscription_reminder']];
function replay(first,second){
  const results=[first,second];
  return captureEvents((args,sql,capture)=>{
    assert.deepEqual(args.slice(0,4),['exec','-T','db','psql']);
    assert.equal(capture,true);
    assert.match(sql,/BEGIN;[\s\S]+SELECT json_agg[\s\S]+ROLLBACK;\s*$/);
    return results.shift();
  });
}
assert.deepEqual(replay(booking,reminders),[booking[1],booking[3],booking[0],booking[2],...reminders]);
for(const rows of [null,booking.slice(1),[...booking,booking[0]],
  [['owner','cancelled'],...booking.slice(1)],[[...booking[0],'extra field'],...booking.slice(1)]]){
  assert.throws(()=>replay(rows,reminders),assert.AssertionError);
}
assert.throws(()=>replay(booking,reminders.toReversed()),assert.AssertionError);
console.log('Local replay rejects incomplete, duplicate, misrouted or unexpected event data');
