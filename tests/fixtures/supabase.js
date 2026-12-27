// Loaded in place of the Supabase SDK by Playwright. All state belongs to this page.
(() => {
  const appUrl = 'https://demon-codi.github.io/Filo-app/';
  const shop = {
    id: 'test', name: 'Barbería Ávila', active: true, address: 'Centro',
    city: 'Maturín', description: 'Prueba', services: [{name: 'Degradado', active: true}]
  };
  const day = 86400000;
  const date = offset => new Date(Date.now() + offset * day).toISOString();
  const slot = date(1).slice(0,10)+'T13:00:00.000Z';
  const payments = [];
  const events = [];
  let booking = null;
  window.testBookingInserts = 0;
  let rejectNextBooking = true;
  let subscriptionState = 'trial';
  window.testSubscriptionState = value => { subscriptionState = value; };

  const listeners = [];
  const roles = new Map([
    ['test@example.com', 'customer'],
    ['owner@example.com', 'owner'],
    ['admin@example.com', 'admin']
  ]);
  let user = null;
  let assurance = 'aal1';
  let recoveryRequested = false;
  let customerPassword = 'original-test-password';

  function changeSession(event, email) {
    const role = roles.get(email);
    user = role ? {email, role, id: role + '-test'} : null;
    assurance = 'aal1';
    for (const listener of listeners) listener(event, user && {user});
  }
  window.testOpenRecoveryLink = () => {
    if (!recoveryRequested) throw Error('No recovery request');
    recoveryRequested = false;
    changeSession('PASSWORD_RECOVERY', 'test@example.com');
  };
  window.testExternalSignOut = () => changeSession('SIGNED_OUT');

  const auth = {
    onAuthStateChange(listener) { listeners.push(listener); },
    async getUser() { return {data: {user}}; },
    async signUp({email, password, options}) {
      if (email !== 'new@example.com' || Array.from(password).length < 8 || options.emailRedirectTo !== appUrl)
        throw Error('Unexpected signup');
      return {data: {session: null}};
    },
    async resetPasswordForEmail(email, {redirectTo}) {
      if (email !== 'test@example.com' || redirectTo !== appUrl) throw Error('Unexpected recovery');
      recoveryRequested = true;
      return {error: null};
    },
    async updateUser({password}) {
      if (password === 'á'.repeat(36)) return {error:{code:'weak_password'}};
      if (user?.role !== 'customer' || Array.from(password).length < 8) throw Error('Unexpected password change');
      customerPassword = password;
      return {data: {user}, error: null};
    },
    async signInWithPassword({email, password}) {
      const expected = roles.get(email) === 'customer' ? customerPassword : 'test-password-123';
      if (!roles.has(email) || password !== expected) return {error: {code: 'invalid_credentials'}};
      changeSession('SIGNED_IN', email);
      return {data: {session: {user}}};
    },
    async signOut() {
      changeSession('SIGNED_OUT');
      return {error: null};
    },
    mfa: {
      async getAuthenticatorAssuranceLevel() {
        return {data: {currentLevel: assurance, nextLevel: 'aal2'}};
      },
      async listFactors() { return {data: {totp: [{id: 'test-factor', status: 'verified'}]}}; },
      async challengeAndVerify({factorId, code}) {
        if (user?.role !== 'admin' || factorId !== 'test-factor' || code !== '654321')
          return {error: {message: 'Invalid test code'}};
        assurance = 'aal2';
        return {error: null};
      }
    }
  };

  async function rpc(name, args) {
    if (name === 'monthly_stats_v1') {
      if (args.p_shop !== shop.id || !/^\d{4}-\d{2}-01$/.test(args.p_month)) return {data:[]};
      return {data:[
        {category:'worker',item:'barber-test',name:'Barbero prueba',pending:0,confirmed:1,completed:2,cancelled:1,cents:1450},
        {category:'service',item:'cut',name:'Degradado',completed:2}
      ]};
    }
    if (name === 'filo_available_slots') return {
      data: [0,15,30,45,60,75,105,120].map(minutes=>({slot:new Date(Date.parse(slot)+minutes*60000).toISOString()}))
    };
    if (name !== 'filo_shop_action' && name !== 'filo_record_renewal') return {data: []};
    if (user?.role !== 'admin' || assurance !== 'aal2' || args.p_shop !== shop.id)
      throw Error('Invalid admin operation');
    if (name === 'filo_shop_action') {
      const expected = subscriptionState === 'suspended' ? 'reactivate' : 'suspend';
      if (!args.p_reason || args.p_action !== expected) throw Error('Invalid admin action');
      subscriptionState = expected === 'suspend' ? 'suspended' : 'trial';
      events.unshift({action: args.p_action, reason: args.p_reason, created_at: date(0), actor_id: user.id});
    } else {
      if (args.p_currency !== 'VES' || Number(args.p_amount) !== 100 || args.p_reference !== '0000123456')
        throw Error('Invalid renewal');
      if (payments.some(p => p.reference === args.p_reference)) return {error: {code: '23505'}};
      payments.push({currency: args.p_currency, amount: args.p_amount, reference: args.p_reference,
        recorded_at: date(0), period_end: date(60)});
      subscriptionState = 'paid';
    }
    return {error: null};
  }

  function from(table) {
    if(table==='push_subscriptions'){
      const state=window.testPush;
      const filters={};
      let changes;
      const query={
        select(){return query;},
        eq(name,value){filters[name]=value;return query;},
        async maybeSingle(){
          if(filters.user_id!==user?.id)throw Error('Missing device owner');
          return {data:state.saved&&state.saved.endpoint===filters.endpoint?{id:'device'}:null};
        },
        insert(row){changes=row;return query;},
        update(keys){changes=keys;return query;},
        async single(){
          if(state.rejectRegistration)return {error:{code:'rejected'}};
          if(!changes.endpoint&&(filters.id!=='device'||filters.user_id!==user?.id))
            throw Error('Wrong update scope');
          state.saved={...state.saved,...changes};
          state.writes=(state.writes||0)+1;
          return {data:{id:'device'}};
        },
        delete(){return query;},
        then(resolve){
          if(state.rejectRemoval)return resolve({error:{code:'offline'}});
          if(filters.endpoint!==state.saved?.endpoint||filters.user_id!==user?.id)
            throw Error('Wrong removal scope');
          state.saved=null;
          resolve({error:null});
        }
      };
      return query;
    }
    if(table==='notifications'&&window.noticeLab)return window.noticeLab.query();
    const query = {
      async single() { return {data: table === 'barbershops' ? shop : {role: user?.role}}; },
      async maybeSingle() {
        if (table !== 'shop_subscriptions') return {data: null};
        return {data: {
          trial_started_at: date(0),
          trial_ends_at: date(subscriptionState === 'expired' ? -1 : 30),
          paid_until: subscriptionState === 'paid' ? payments[0]?.period_end ?? date(60) : null,
          suspended: subscriptionState === 'suspended'
        }};
      },
      async insert(value) {
        if (table !== 'bookings') return {error: null};
        window.testBookingInserts++;
        if (value.payment_method !== 'at_shop') throw Error('Wrong payment method');
        if (rejectNextBooking) {
          rejectNextBooking = false;
          return {error: {code: '23P01'}};
        }
        booking = {id: 'booking-test', appointment_at: value.appointment_at, status: 'confirmed', price: 7,
          barbershops: {name: shop.name}, services: {name: 'Degradado'}, barbers: {name: 'Barbero prueba'}};
        return {error: null};
      },
      update(value) {
        if (table !== 'bookings') throw Error('Unexpected update');
        booking.status = value.status;
        return this;
      },
      then(resolve) {
        const rows = {
          barbershops: [shop],
          services: [{id: 'service-test', name: 'Degradado', price: 7, duration_minutes: 40, active: true}],
          barbers: [{id: 'barber-test', name: 'Barbero prueba', active: true}],
          bookings: booking ? [booking] : [],
          subscription_payments: payments,
          admin_shop_events: events
        };
        resolve({data: rows[table] ?? [], count: 0, error: null});
      }
    };
    for (const method of ['select', 'eq', 'order', 'limit', 'gte', 'gt', 'lt', 'range', 'in', 'is'])
      query[method] = () => query;
    return query;
  }
  if(window.noticeLab){
    const {email}=window.noticeLab;
    auth.onAuthStateChange=listener=>{
      listeners.push(listener);
      return {data:{subscription:{unsubscribe(){listeners.splice(listeners.indexOf(listener),1);}}}};
    };
    // Deliver the restored identity after the deferred app has subscribed.
    window.noticeLab.restore=()=>changeSession('INITIAL_SESSION',email);
    if(location.search!=='?early')window.addEventListener('load',window.noticeLab.restore,{once:true});
  }
  window.supabase = {createClient: () => ({auth, rpc, from})};
})();
