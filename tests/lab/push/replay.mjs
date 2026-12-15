// Capture only synthetic event types and recipient roles. Keep every SQL fixture's rollback.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const snapshot=`
SELECT json_agg(json_build_array(p.role,n.kind) ORDER BY p.role,n.kind COLLATE "C")
FROM filo_private.push_outbox q
JOIN public.notifications n ON n.id=q.notification_id
JOIN public.push_subscriptions s ON s.id=q.device_id
JOIN public.profiles p ON p.id=s.user_id
WHERE q.state='pending' AND n.recipient_id=s.user_id
  AND s.endpoint='https://fcm.googleapis.com/filo-lab/'||p.id;
`;

export function captureEvents(compose){
  function run(name){
    const sql=readFileSync(new URL('../'+name,import.meta.url),'utf8').trimEnd();
    const end='\nROLLBACK;';
    assert.ok(sql.endsWith(end),'A rollback-only fixture is required');
    return compose(['exec','-T','db','psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],
      sql.slice(0,-end.length)+snapshot+end+'\n',true);
  }
  const bookings=run('booking-push.sql');
  const reminders=run('reminders.sql');
  assert.deepEqual(bookings,[['customer','cancelled'],['customer','confirmed'],
    ['owner','cancelled'],['owner','new_booking']]);
  assert.deepEqual(reminders,[['customer','appointment_reminder'],['owner','subscription_reminder']]);
  // Replay two independent transactions. Deliver the creation before its cancellation.
  return [...bookings.filter(([,kind])=>kind!=='cancelled'),
    ...bookings.filter(([,kind])=>kind==='cancelled'),...reminders];
}
