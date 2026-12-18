import {randomUUID} from 'node:crypto';

// The two real subscriptions stay inside the consent queue. Only random stand-ins
// reach the disposable PostgREST service, under the customer's own RLS policies.
export function pairRoutes({relay,compose}){
  function singleDevice(token,method,path,data){
    const result=relay({service:'rest',method,path,
      headers:{authorization:token,'content-type':'application/json',prefer:'return=representation'},
      body:data&&Buffer.from(JSON.stringify(data)).toString('base64')});
    if(result.status!==(method==='POST'?201:200))throw Error('Device registration unavailable');
    const rows=JSON.parse(result.body);
    if(method==='GET'&&Array.isArray(rows)&&rows.length!==1)return null;
    if(!Array.isArray(rows)||rows.length!==1||!/^([a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12})$/.test(rows[0].id))
      throw Error('Unexpected device registration');
    return rows[0].id;
  }
  return {
    // Only the new session's RLS-visible rows can identify a previous device.
    ownDevice:token=>singleDevice(token,'GET','push_subscriptions?select=id&limit=2'),
    register:token=>singleDevice(token,'POST','push_subscriptions?select=id',{
      endpoint:'https://fcm.googleapis.com/filo-lab/'+randomUUID(),
      p256dh:'a'.repeat(87),auth_key:'b'.repeat(22)
    }),
    remove:(token,id)=>singleDevice(token,'DELETE','push_subscriptions?select=id&id=eq.'+id)===id,
    matches(device,notice){
      // Constant SQL on the host. Require two different customers and exactly one
      // queued destination for this booking event, including the RLS-visible notice.
      const rows=compose(['exec','-T','db','psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],`
        SELECT coalesce(json_agg(json_build_object(
          'booking',b.id,'kind',n.kind,'notice',n.id,'device',q.device_id,
          'valid',q.state='pending' AND q.attempts=0 AND n.recipient_id=s.user_id
            AND b.customer_id=s.user_id AND b.status::text=n.kind::text
            AND (SELECT count(*)=2 AND count(DISTINCT user_id)=2 FROM public.push_subscriptions)
        )), '[]'::json)
        FROM filo_private.push_outbox q
        JOIN public.notifications n ON n.id=q.notification_id
        JOIN public.bookings b ON b.id=n.booking_id
        JOIN public.push_subscriptions s ON s.id=q.device_id;
      `,true).filter(row=>row.booking===notice.booking&&row.kind===notice.kind);
      return rows.length===1&&rows[0].valid===true&&rows[0].device===device&&rows[0].notice===notice.id;
    }
  };
}
