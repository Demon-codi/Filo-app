import assert from 'node:assert/strict';

// A reduced viewport models the space above a mobile keyboard. The OS keyboard
// and its accessory bar still need a physical check in the installed PWA.
export async function checkSearchRotation(page){
  const portrait=page.viewportSize();
  const nav=page.locator('.bottom-nav');
  const position=()=>nav.evaluate(el=>getComputedStyle(el).position);
  const shop=page.locator('#shopSearch'),service=page.locator('#serviceSearch');
  await shop.fill('Ávila');
  assert.equal(await position(),'fixed');
  for(const [field,text] of [[shop,'Ávila'],[service,'Degradado']]){
    if(field===service)await service.fill(text);
    for(const height of [390,154]){
      await page.setViewportSize({width:844,height});
      const visible=await field.evaluate(async input=>{
        input.scrollIntoView({block:'center',behavior:'instant'});
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const r=input.getBoundingClientRect();
        const x=r.left+r.width/2;
        return document.activeElement===input&&[r.top+3,r.bottom-3].every(y=>
          document.elementFromPoint(x,y)===input);
      });
      assert.ok(visible,'Both edges of the focused search field must be unobstructed at height '+height);
      assert.equal(await position(),'static');
      assert.equal(await field.inputValue(),text);
    }
    await page.setViewportSize(portrait);
    assert.equal(await field.inputValue(),text);
    assert.equal(await position(),'fixed');
  }
  await page.setViewportSize({width:844,height:390});
  await service.blur();
  assert.equal(await position(),'fixed');
  assert.equal(await shop.inputValue(),'Ávila');
  await page.locator('.shop-card').waitFor();
  await page.setViewportSize(portrait);
  await shop.fill('');
  await service.fill('');
  await service.blur();
  await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
}
