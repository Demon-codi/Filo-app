import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

// Compare only synthetic account labels and endpoint fingerprints on the host.
// Keep the internal queue and the browser's subscription material out of the UI.
export function readDeviceRoutes(compose){
  return compose(['exec','-T','db','psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],`
    SELECT json_build_object(
      'queued', (SELECT count(*) FROM filo_private.push_outbox),
      'devices', coalesce(json_agg(json_build_array(
        CASE u.email WHEN 'alice@filo.example' THEN 'alice' WHEN 'bob@filo.example' THEN 'bob' END,
        encode(sha256(convert_to(s.endpoint,'UTF8')),'hex'),
        CASE WHEN q.device_id IS NULL THEN 'idle'
          WHEN q.state='pending' AND q.attempts=0 AND n.kind='confirmed'
            AND b.status='confirmed' AND n.recipient_id=s.user_id AND b.customer_id=s.user_id
          THEN 'confirmed' ELSE 'unexpected' END
      ) ORDER BY u.email),'[]'::json))
    FROM public.push_subscriptions s
    LEFT JOIN auth.users u ON u.id=s.user_id
    LEFT JOIN filo_private.push_outbox q ON q.device_id=s.id
    LEFT JOIN public.notifications n ON n.id=q.notification_id
    LEFT JOIN public.bookings b ON b.id=n.booking_id;
  `,true);
}

const fingerprint=endpoint=>createHash('sha256').update(endpoint).digest('hex');

async function inbox(page){
  await page.click('#notificationsBtn');
  await page.getByText('Últimos avisos',{exact:true}).waitFor();
  const count=await page.locator('#notificationsList article').count();
  await page.click('#notificationsClose');
  return count;
}

// A stays signed in on the control phone while the shared phone switches to B.
// Require a new booking from each customer so an empty queue cannot pass.
export async function checkAccountSwitch({shared,control,login,logout,enablePush,book,routes}){
  const previous=fingerprint(await enablePush(shared));
  await login('alice',control);
  await control.click('#accountClose');
  await control.evaluate(()=>window.testPush.permission='granted');
  const alice=fingerprint(await enablePush(control));
  assert.notEqual(previous,alice);
  await logout(shared);
  assert.deepEqual(routes(),{queued:0,devices:[['alice',alice,'idle']]});

  await login('bob',shared);
  await shared.click('#accountClose');
  const bob=fingerprint(await enablePush(shared));
  assert.equal(new Set([previous,alice,bob]).size,3);
  assert.deepEqual(routes(),{queued:0,devices:[['alice',alice,'idle'],['bob',bob,'idle']]});
  const a=await inbox(control),b=await inbox(shared);

  await book(control);
  assert.deepEqual(routes(),{queued:1,devices:[['alice',alice,'confirmed'],['bob',bob,'idle']]});
  assert.equal(await inbox(control),a+1);
  assert.equal(await inbox(shared),b);

  await book(shared);
  assert.deepEqual(routes(),{queued:2,devices:[['alice',alice,'confirmed'],['bob',bob,'confirmed']]});
  assert.equal(await inbox(control),a+1);
  assert.equal(await inbox(shared),b+1);

  await logout(shared);
  assert.deepEqual(routes(),{queued:1,devices:[['alice',alice,'confirmed']]});
  await logout(control);
  assert.deepEqual(routes(),{queued:0,devices:[]});
}
