// Browser API simulation. No permission, push provider or external request.
(()=>{
  const state=window.testPush={permission:'denied',requests:0,subscriptions:0,revocations:0};
  let current=null;
  const manager={
    async getSubscription(){return current;},
    async subscribe(options){
      if(!options.userVisibleOnly||options.applicationServerKey?.length!==65)
        throw Error('Invalid push subscription options');
      const endpoint='https://fcm.googleapis.com/filo-test/'+crypto.randomUUID();
      const subscription={
        endpoint,
        toJSON(){return {endpoint,keys:{p256dh:'A'.repeat(87),auth:'B'.repeat(22)}};},
        async unsubscribe(){
          if(current!==subscription)return false;
          current=null;
          state.revocations++;
          return true;
        }
      };
      state.subscriptions++;
      current=subscription;
      return current;
    }
  };
  const registration={scope:new URL("./",location.href).href,active:{},pushManager:manager};
  Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:Object.assign(new EventTarget(),{
    async getRegistration(){return registration;},
    async register(){return registration;},
    ready:Promise.resolve(registration)
  })});
  Object.defineProperty(window,'PushManager',{configurable:true,value:class {}});
  Object.defineProperty(window,'Notification',{configurable:true,value:{
    async requestPermission(){
      state.requests++;
      return state.permission;
    }
  }});
})();
