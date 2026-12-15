-- Run only in the isolated two-shop lab, before the SDK or browser fixtures.
BEGIN;
DO $$
DECLARE
  sample public.bookings%rowtype;
  shop_owner uuid;
  appointment uuid;
  second_device uuid;
  phase text;
  expected_count int;
BEGIN
  IF EXISTS (SELECT FROM public.push_subscriptions)
     OR EXISTS (SELECT FROM filo_private.push_outbox)
     OR (SELECT count(*) FROM public.profiles) <> 5
     OR (SELECT count(*) FROM public.barbershops) <> 2 THEN
    RAISE EXCEPTION 'Expected a fresh two-shop lab without devices';
  END IF;
  SELECT b.* INTO STRICT sample
    FROM public.bookings b JOIN auth.users u ON u.id=b.customer_id
    WHERE b.status='confirmed' AND u.email='bob@filo.example';
  SELECT owner_id INTO STRICT shop_owner FROM public.barbershops WHERE id=sample.barbershop_id;

  -- Include the other shop, another customer and the administrator as negative controls.
  INSERT INTO public.push_subscriptions(user_id,endpoint,p256dh,auth_key)
    SELECT id,'https://fcm.googleapis.com/filo-lab/'||id,repeat('a',87),repeat('b',22)
    FROM public.profiles;
  INSERT INTO public.push_subscriptions(user_id,endpoint,p256dh,auth_key)
    VALUES(sample.customer_id,'https://web.push.apple.com/filo-lab/second',repeat('c',87),repeat('d',22))
    RETURNING id INTO second_device;
  INSERT INTO public.bookings(barbershop_id,customer_id,barber_id,service_id,appointment_at)
    VALUES(sample.barbershop_id,sample.customer_id,sample.barber_id,sample.service_id,sample.appointment_end)
    RETURNING id INTO appointment;

  -- Two customer confirmations and one owner alert. Unsubscribe one device
  -- before delivery, then cancel twice to exercise the status transition guard.
  FOREACH phase IN ARRAY ARRAY['booked','unsubscribed','cancelled'] LOOP
    IF phase='booked' THEN
      expected_count:=3;
    ELSIF phase='unsubscribed' THEN
      expected_count:=2;
      DELETE FROM public.push_subscriptions WHERE id=second_device AND user_id=sample.customer_id;
    ELSE
      expected_count:=4;
      UPDATE public.bookings SET status='cancelled' WHERE id=appointment;
      UPDATE public.bookings SET status='cancelled' WHERE id=appointment;
    END IF;
    IF (SELECT count(*) FROM filo_private.push_outbox)<>expected_count OR
       EXISTS (
         SELECT FROM filo_private.push_outbox q
         JOIN public.notifications n ON n.id=q.notification_id
         JOIN public.push_subscriptions s ON s.id=q.device_id
         WHERE q.state<>'pending' OR q.attempts<>0 OR n.booking_id IS DISTINCT FROM appointment
           OR s.user_id<>n.recipient_id
       ) THEN
      RAISE EXCEPTION 'Unexpected booking push destination or state after %',phase;
    END IF;
    IF EXISTS (
      WITH expected(kind,recipient) AS (
        VALUES ('confirmed',sample.customer_id),('new_booking',shop_owner)
        UNION ALL SELECT 'cancelled',sample.customer_id WHERE phase='cancelled'
        UNION ALL SELECT 'cancelled',shop_owner WHERE phase='cancelled'
      ), actual AS (
        SELECT n.kind,n.recipient_id FROM public.notifications n WHERE n.booking_id=appointment
      )
      (TABLE expected EXCEPT ALL TABLE actual)
      UNION ALL
      (TABLE actual EXCEPT ALL TABLE expected)
    ) THEN
      RAISE EXCEPTION 'Missing, duplicate or misdirected booking notice after %',phase;
    END IF;
  END LOOP;
END $$;
ROLLBACK;
