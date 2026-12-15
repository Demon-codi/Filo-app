import {generateVAPIDKeys,sendNotification} from 'web-push';

// A different signing key for each private lab. No live project settings or credentials.
export function delivery(){
  const vapidDetails={subject:'https://github.com/Demon-codi/Filo-app',...generateVAPIDKeys()};
  const options={vapidDetails,TTL:60,urgency:'high',timeout:10000,headers:{'User-Agent':'FILO-Lab/1.0'},
    proxy:process.env.HTTPS_PROXY||process.env.https_proxy};
  const payload=JSON.stringify({title:'FILO Lab',body:'Aviso remoto de prueba',tag:'filo-lab-remote'});
  return {publicKey:vapidDetails.publicKey,
    send:subscription=>sendNotification(subscription,payload,options)};
}
