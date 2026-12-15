// Appended to flows.mjs. All paths belong to generated shops in this run.
const bucket='filo-shop-images';
const storageUrl='http://storage:5000/object/';
const storeRequest=(user,path,method='GET',body,type='application/json')=>
  fetch(storageUrl+path,{method,body,headers:{
    ...(user?{Authorization:'Bearer '+user.access_token}:{}),'Content-Type':type
  },signal:AbortSignal.timeout(10000),redirect:'error'});
const picture=(id,slot='photo1')=>id+'/'+slot+'.jpg';
const publish=(user,id,bytes=imageBytes)=>storeRequest(user,bucket+'/'+picture(id),'POST',bytes,'image/jpeg');
async function publicImage(id) {
  const response=await storeRequest(null,'public/'+bucket+'/'+picture(id));
  assert.equal(response.status,200,'Public gallery response');
  assert.equal(response.headers.get('content-type'),'image/jpeg');
  const bytes=Buffer.from(await response.arrayBuffer());
  assert.ok(imageBytes.equals(bytes),'Unexpected image bytes');
  return bytes;
}
async function gallery(user,id){
  const response=await storeRequest(user,'list/'+bucket,'POST',JSON.stringify({prefix:id+'/'}));
  assert.equal(response.status,200,'Owner gallery');
  return (await response.json()).map(x=>x.name);
}
async function removePicture(user,id){
  const response=await storeRequest(user,bucket,'DELETE',JSON.stringify({prefixes:[picture(id)]}));
  assert.equal(response.status,200,'Removal request');
  return (await response.json()).length;
}
const snapshots=new Map();
for(const [session,id] of [[owner,shop],[secondOwner,secondShop]]){
  const upload=await publish(session,id);
  assert.equal(upload.status,200,'Owner upload');
  snapshots.set(id,await publicImage(id));
  assert.deepEqual(await gallery(session,id),['photo1.jpg']);
}
assert.deepEqual(await gallery(owner,secondShop),[]);
assert.deepEqual(await gallery(alice,shop),[]);
assert.equal(await removePicture(owner,secondShop),0);
await publicImage(secondShop);
assert.equal(await removePicture(owner,shop),1);
assert.deepEqual(await gallery(owner,shop),[]);
// Logical database backups do not contain the JPEG. Restore from the saved copy.
const restoredImage=await publish(owner,shop,snapshots.get(shop));
assert.equal(restoredImage.status,200);
assert.ok(snapshots.get(shop).equals(await publicImage(shop)));
assert.equal(await removePicture(owner,shop),1);
console.log('Restored a removed fixture image from its in-memory copy, byte for byte');
await publicImage(secondShop);
assert.equal(await removePicture(secondOwner,secondShop),1);
assert.deepEqual(await gallery(secondOwner,secondShop),[]);
console.log('Storage uploads, public JPEGs, per-shop listings and removal isolation passed');
