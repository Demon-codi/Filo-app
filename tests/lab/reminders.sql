-- Only after the synthetic two-shop flow. Keep now() fixed across boundary tests.
BEGIN;
DO $$
DECLARE
  appointment public.bookings%rowtype;
  owner_id_expected uuid;
  threshold timestamptz := now() + interval '3 days';
  delta interval;
BEGIN
  SELECT * INTO STRICT appointment FROM public.bookings WHERE status='confirmed';
  SELECT owner_id INTO STRICT owner_id_expected FROM public.barbershops
    WHERE id=appointment.barbershop_id;
  -- No provider is contacted. Device rows and queue entries disappear on rollback.
  INSERT INTO public.push_subscriptions(user_id,endpoint,p256dh,auth_key)
    SELECT id,'https://fcm.googleapis.com/filo-lab/'||id,repeat('a',87),repeat('b',22)
    FROM public.profiles;
  UPDATE public.bookings SET appointment_at=now()+interval '1 hour',
    appointment_end=now()+interval '90 minutes' WHERE status='cancelled';
  UPDATE public.shop_subscriptions SET trial_started_at=threshold-interval '720 hours',
    trial_ends_at=threshold, paid_until=NULL,suspended=true
    WHERE barbershop_id=appointment.barbershop_id;

  FOREACH delta IN ARRAY ARRAY[interval '-1 hour',interval '0',interval '24 hours 1 second'] LOOP
    UPDATE public.bookings SET appointment_at=now()+delta,
      appointment_end=now()+delta+interval '30 minutes' WHERE id=appointment.id;
    PERFORM filo_private.generate_reminders();
  END LOOP;
  -- An expired plan and a paid extension beyond the trial window must both be skipped.
  UPDATE public.shop_subscriptions SET suspended=false,paid_until=threshold+interval '1 second'
    WHERE barbershop_id=appointment.barbershop_id;
  PERFORM filo_private.generate_reminders();
  UPDATE public.shop_subscriptions SET paid_until=NULL,trial_started_at=now()-interval '720 hours',
    trial_ends_at=now() WHERE barbershop_id=appointment.barbershop_id;
  PERFORM filo_private.generate_reminders();
  IF EXISTS (SELECT FROM public.notifications WHERE kind IN ('appointment_reminder','subscription_reminder')) THEN
    RAISE EXCEPTION 'Reminder outside eligible window';
  END IF;

  UPDATE public.bookings SET appointment_at=now()+interval '24 hours',
    appointment_end=now()+interval '24 hours 30 minutes' WHERE id=appointment.id;
  UPDATE public.shop_subscriptions SET paid_until=threshold
    WHERE barbershop_id=appointment.barbershop_id;
  PERFORM filo_private.generate_reminders();
  PERFORM filo_private.generate_reminders();
  IF (SELECT count(*) FROM public.notifications WHERE kind='appointment_reminder')<>1 OR
     NOT EXISTS (SELECT FROM public.notifications WHERE kind='appointment_reminder'
       AND booking_id=appointment.id AND recipient_id=appointment.customer_id) THEN
    RAISE EXCEPTION 'Expected a single reminder for the booked customer';
  END IF;
  IF (SELECT count(*) FROM public.notifications WHERE kind='subscription_reminder')<>1 OR
     NOT EXISTS (SELECT FROM public.notifications WHERE kind='subscription_reminder'
       AND recipient_id=owner_id_expected AND booking_id IS NULL) THEN
    RAISE EXCEPTION 'Expected a single reminder for the right owner';
  END IF;
  IF (SELECT count(*) FROM filo_private.push_outbox)<>2 OR
     (SELECT count(DISTINCT n.kind) FROM filo_private.push_outbox q
      JOIN public.notifications n ON n.id=q.notification_id
      JOIN public.push_subscriptions s ON s.id=q.device_id
      WHERE s.user_id=n.recipient_id AND q.state='pending'
        AND n.kind IN ('appointment_reminder','subscription_reminder'))<>2 THEN
    RAISE EXCEPTION 'Unexpected device or reminder count';
  END IF;
END $$;
ROLLBACK;
