-- This file runs only against the restored synthetic copy. The local settings
-- simulate the JWT claims that PostgREST supplies after authenticating a user.
BEGIN;
SET LOCAL statement_timeout = '15s';
DO $$
DECLARE
  sample public.bookings%ROWTYPE;
  customer uuid;
  other_customer uuid;
  shop_owner uuid;
  other_owner uuid;
  admin_id uuid;
  day_ve date;
  candidate timestamptz;
  appointment uuid;
  who uuid;
BEGIN
  IF current_database() <> 'filo_restore'
     OR (SELECT count(*) FROM auth.users) <> 5
     OR (SELECT count(*) FROM public.barbershops) <> 2 THEN
    RAISE EXCEPTION 'Expected restored two-shop lab';
  END IF;
  SELECT id INTO STRICT customer FROM auth.users WHERE email='alice@filo.example';
  SELECT id INTO STRICT other_customer FROM auth.users WHERE email='bob@filo.example';
  SELECT id INTO STRICT shop_owner FROM auth.users WHERE email='owner@filo.example';
  SELECT id INTO STRICT other_owner FROM auth.users WHERE email='owner2@filo.example';
  SELECT id INTO STRICT admin_id FROM auth.users WHERE email='admin@filo.example';
  SELECT b.* INTO STRICT sample FROM public.bookings b
    JOIN public.barbershops s ON s.id=b.barbershop_id
    WHERE s.owner_id=shop_owner ORDER BY b.appointment_at LIMIT 1;
  day_ve := (sample.appointment_at AT TIME ZONE 'America/Caracas')::date;

  SET LOCAL ROLE anon;
  IF EXISTS (SELECT FROM public.profiles)
     OR (SELECT count(*) FROM public.barbershops WHERE active) <> 2
     OR has_any_column_privilege('public.bookings','SELECT') THEN
    RAISE EXCEPTION 'Restored guest visibility differs';
  END IF;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',json_build_object('sub',customer,'aal','aal1')::text,true);
  IF auth.uid() IS DISTINCT FROM customer OR NOT row_security_active('public.bookings') THEN
    RAISE EXCEPTION 'Expected customer RLS context';
  END IF;
  SELECT slot INTO STRICT candidate
    FROM public.filo_available_slots(sample.barber_id,sample.service_id,day_ve)
    ORDER BY slot LIMIT 1;
  INSERT INTO public.bookings(barbershop_id,customer_id,barber_id,service_id,appointment_at,payment_method)
    VALUES(sample.barbershop_id,customer,sample.barber_id,sample.service_id,candidate,'at_shop')
    RETURNING id INTO appointment;
  IF NOT EXISTS (SELECT FROM public.bookings WHERE id=appointment AND status='confirmed'
                 AND price=sample.price AND currency='USD' AND payment_currency='VES')
     OR NOT EXISTS (SELECT FROM public.notifications WHERE booking_id=appointment AND kind='confirmed') THEN
    RAISE EXCEPTION 'Restored booking or receipt failed';
  END IF;

  FOREACH who IN ARRAY ARRAY[other_customer,other_owner] LOOP
    PERFORM set_config('request.jwt.claims',json_build_object('sub',who,'aal','aal1')::text,true);
    IF EXISTS (SELECT FROM public.bookings WHERE id=appointment)
       OR EXISTS (SELECT FROM public.notifications WHERE booking_id=appointment) THEN
      RAISE EXCEPTION 'Restored booking crossed account boundaries';
    END IF;
    UPDATE public.bookings SET status='cancelled' WHERE id=appointment;
    IF FOUND THEN RAISE EXCEPTION 'Another profile could cancel the restored booking'; END IF;
  END LOOP;

  PERFORM set_config('request.jwt.claims',json_build_object('sub',other_customer,'aal','aal1')::text,true);
  BEGIN
    INSERT INTO public.bookings(barbershop_id,customer_id,barber_id,service_id,appointment_at,payment_method)
      VALUES(sample.barbershop_id,other_customer,sample.barber_id,sample.service_id,candidate,'at_shop');
    RAISE EXCEPTION 'Restored booking overlap accepted';
  EXCEPTION WHEN exclusion_violation THEN NULL;
  END;

  PERFORM set_config('request.jwt.claims',json_build_object('sub',shop_owner,'aal','aal1')::text,true);
  IF NOT EXISTS (SELECT FROM public.bookings WHERE id=appointment AND status='confirmed')
     OR NOT EXISTS (SELECT FROM public.notifications WHERE booking_id=appointment AND kind='new_booking') THEN
    RAISE EXCEPTION 'Restored owner agenda or notification failed';
  END IF;
  UPDATE public.bookings SET status='cancelled' WHERE id=appointment;
  IF NOT FOUND THEN RAISE EXCEPTION 'Restored owner cancellation failed'; END IF;
  PERFORM set_config('request.jwt.claims',json_build_object('sub',customer,'aal','aal1')::text,true);
  IF NOT EXISTS (SELECT FROM public.filo_available_slots(sample.barber_id,sample.service_id,day_ve) WHERE slot=candidate)
     OR NOT EXISTS (SELECT FROM public.notifications WHERE booking_id=appointment AND kind='cancelled') THEN
    RAISE EXCEPTION 'Restored cancellation did not release the slot or notify the customer';
  END IF;

  PERFORM set_config('request.jwt.claims',json_build_object('sub',admin_id,'aal','aal1')::text,true);
  IF EXISTS (SELECT FROM public.subscription_payments) THEN
    RAISE EXCEPTION 'Restored payment access without second factor';
  END IF;
  BEGIN
    PERFORM public.filo_shop_action(sample.barbershop_id,'suspend','Restore check');
    RAISE EXCEPTION 'Restored admin action accepted without second factor';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('request.jwt.claims',json_build_object('sub',admin_id,'aal','aal2')::text,true);
  IF NOT EXISTS (SELECT FROM public.subscription_payments WHERE barbershop_id=sample.barbershop_id) THEN
    RAISE EXCEPTION 'Restored verified admin cannot read the test payment';
  END IF;
  PERFORM public.filo_shop_action(sample.barbershop_id,'suspend','Restore check');
  IF NOT EXISTS (SELECT FROM public.shop_subscriptions WHERE barbershop_id=sample.barbershop_id AND suspended) THEN
    RAISE EXCEPTION 'Restored verified admin could not suspend the test shop';
  END IF;
END $$;
ROLLBACK;
