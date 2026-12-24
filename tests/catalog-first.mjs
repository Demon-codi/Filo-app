import assert from 'node:assert/strict';

// Hold only the private reads. The public directory and its filters must work
// even if the favorite list is slow, fails, or belongs to a superseded load.
export async function checkCatalogFirst(page){
  await page.evaluate(()=>{
    const from=authClient.from;
    const pending=window.favoriteReads=[];
    authClient.from=function(table){
      const q=from.call(this,table);
      if(table==='shop_favorites'){
        q.then=resolve=>pending.push(resolve);
      }
      return q;
    };
    window.resetFavoriteReads=()=>{authClient.from=from;};
  });
  const favorite=page.locator('#shopList [data-favorite-id="test"]');
  const reserve=page.locator('#shopList .primary-button');
  const details=page.locator('#shopList [data-profile-id="test"]');
  async function refresh(count){
    await page.evaluate(()=>{void loadCatalog();});
    await page.waitForFunction(n=>window.favoriteReads.length===n,count);
    await reserve.waitFor({timeout:2000});
    assert.ok(await reserve.isEnabled());
    assert.ok(await favorite.isDisabled());
  }
  try{
    await refresh(1);
    await page.evaluate(()=>loadCatalog(true));
    await details.focus();
    await page.evaluate(()=>window.favoriteReads[0]({data:[{barbershop_id:'test'}]}));
    await page.locator('#shopList .heart[aria-pressed=true]:enabled').waitFor();
    assert.ok(await favorite.isEnabled());
    assert.ok(await details.evaluate(node=>node===document.activeElement));
    assert.equal(await page.locator('.favorites-row [data-profile-id]').count(),1);
    await refresh(2);
    await refresh(3);
    await page.evaluate(()=>window.favoriteReads[2]({error:{message:'offline'}}));
    await page.locator('#shopList .heart[aria-pressed=false]:enabled').waitFor();
    await page.evaluate(async()=>{
      window.favoriteReads[1]({data:[{barbershop_id:'test'}]});
      await new Promise(resolve=>setTimeout(resolve,0));
      await loadCatalog(true);
    });
    assert.equal(await favorite.getAttribute('aria-pressed'),'false');
    assert.ok(await favorite.isEnabled());
    assert.equal(await page.evaluate(()=>window.favoriteReads.length),3);
  }finally{
    await page.evaluate(()=>window.resetFavoriteReads());
  }
}
