import assert from 'node:assert/strict';

// Approximate the embedded catalogue read in SQL. Never expose row contents or plan text.
const catalogue = `SELECT b.id,b.name,b.address,b.description,b.city,s.items
  FROM public.barbershops b LEFT JOIN LATERAL (
    SELECT json_agg(json_build_object('name',name,'active',active)) AS items
    FROM public.services WHERE barbershop_id=b.id
  ) s ON true WHERE b.active ORDER BY b.name`;

export function checkCatalog(compose) {
  for (const shops of [50,250,500]) {
    // One psql session per size. Roll back the entire fixture before the booking tests.
    const statements = [`BEGIN;
      INSERT INTO public.barbershops (owner_id,name,address,description)
        SELECT (SELECT id FROM auth.users WHERE email='owner@filo.example'),
               'Local '||i,'Maturín '||i,'Barbería de prueba'
        FROM generate_series(1,${shops}) i;
      INSERT INTO public.services (barbershop_id,name,price,duration_minutes,active)
        SELECT b.id,'Servicio '||i,10,30,i<=8
        FROM public.barbershops b CROSS JOIN generate_series(1,10) i;
      ANALYZE public.barbershops;
      ANALYZE public.services;
      ANALYZE public.profiles;`];
    const cases = [['anon','default'],['authenticated','default']];
    if (shops === 500) cases.push(['authenticated','off'],['authenticated','default']);
    for (const [role,jit] of cases) {
      if (role === 'authenticated') statements.push(`
        DO $$ BEGIN PERFORM set_config('request.jwt.claims',json_build_object(
          'sub',(SELECT id FROM auth.users WHERE email='alice@filo.example'),
          'role','authenticated','aal','aal1')::text,true); END $$;`);
      statements.push(`SET LOCAL ROLE ${role};
        SET LOCAL jit = ${jit};
        SELECT count(*),min(json_array_length(items)),max(json_array_length(items)),
               bool_and(NOT jsonb_path_exists(items::jsonb, '$[*] ? (@.active == false)'))
          FROM (${catalogue}) q;`,'\\echo END_RESULT');
      for (let n=0;n<6;n++) {
        statements.push(`EXPLAIN (ANALYZE, TIMING OFF, FORMAT JSON) ${catalogue};`,'\\echo END_RESULT');
      }
      statements.push('RESET ROLE;');
    }
    statements.push('ROLLBACK;');
    const output = compose(['exec','-T','db','psql','-XqAt','-v','ON_ERROR_STOP=1',
      '-U','postgres','-d','postgres'],statements.join('\n'),'fingerprint');
    const records = output.split('END_RESULT').map(record=>record.trim());
    assert.ok(records.pop()==='' && records.length===cases.length*7,'Unexpected result format');
    for (const [role,jit] of cases) {
      assert.ok(records.shift()===shops+'|8|8|t','Unexpected catalogue visibility');
      const samples = records.splice(0,6).map(raw=>JSON.parse(raw)[0]).slice(1);
      const times = samples.map(plan=>plan['Execution Time']).sort((a,b)=>a-b);
      assert.equal(times.length,5);
      assert.ok(times.every(Number.isFinite));
      console.log(JSON.stringify({shops,role,jit,compiled:!!samples[0].JIT,medianMs:times[2]}));
    }
    assert.equal(records.length,0);
  }
}
