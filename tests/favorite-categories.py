import asyncio, uuid
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

async def main():
 async with async_playwright() as p:
  browser = await p.chromium.launch(headless=True)
  context = await signed_in_context(browser, viewport={'width':1280,'height':1800})
  page = await context.new_page()
  page.on('pageerror', lambda e: print('PAGEERROR', e))
  page.on('console', lambda m: m.type == 'error' and print('CONSOLE', m.text))
  text = 'Phrase test catégories ' + str(uuid.uuid4())
  saved, headers, base = [], None, None
  async def response(r):
   nonlocal headers, base
   if '/rest/v1/user_favorites' in r.url and r.request.method == 'GET' and r.status == 200:
    headers = await r.request.all_headers()
    base = r.url.split('?')[0]
   if '/rest/v1/user_favorites' in r.url and r.request.method == 'POST' and r.status == 201:
    saved.extend(row['id'] for row in await r.json())
  page.on('response', response)
  await context.route('**/api/voices', lambda r: r.fulfill(json={'voice_id':'test','name':'Voix test'}))
  try:
   await page.goto('http://localhost:8080/dire')
   await expect(page.get_by_role('button', name='Tel quel', exact=True)).to_be_visible()
   await page.get_by_role('textbox').fill(text)
   await page.get_by_role('button',name='Générer',exact=True).click()
   await expect(page.get_by_role('button',name='Ajouter aux favoris',exact=True)).to_be_enabled()
   await page.get_by_role('button',name='Ajouter aux favoris',exact=True).click()
   await expect(page.get_by_role('button',name='Retirer des favoris',exact=True)).to_be_enabled()
   await page.get_by_role('link',name='Favoris',exact=True).click()
   card = page.get_by_role('listitem').filter(has_text=text)
   await expect(card.get_by_role('combobox',name='Catégorie',exact=True)).to_have_value('divers')
   print('Nouveau favori rangé dans Divers OK')
   for value, label in [('urgence','Urgence'),('aides_frequentes','Aides fréquentes'),('loisirs','Loisirs'),('divers','Divers')]:
    await expect(card.get_by_role('combobox',name='Catégorie',exact=True)).to_be_enabled()
    await card.get_by_role('combobox',name='Catégorie',exact=True).select_option(value)
    region = page.get_by_role('region',name=label)
    await expect(region.get_by_role('listitem').filter(has_text=text)).to_be_visible()
    await expect(card.get_by_role('combobox',name='Catégorie',exact=True)).to_be_enabled()
    await page.reload()
    await expect(region.get_by_role('listitem').filter(has_text=text).get_by_role('combobox',name='Catégorie',exact=True)).to_have_value(value)
    print('Classement et persistance '+label+' OK')
   await page.screenshot(path='/tmp/browser/favorite-categories/desktop.png')
   await page.set_viewport_size({'width':390,'height':844})
   await expect(card.get_by_role('combobox',name='Catégorie',exact=True)).to_be_enabled()
   assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
   await card.screenshot(path='/tmp/browser/favorite-categories/mobile.png')
   print('Classement sans débordement sur téléphone OK')
   assert headers and base and len(saved)==1
   headers["prefer"] = "return=representation"
   result = await context.request.patch(base+'?id=eq.'+str(uuid.uuid4()),headers=headers,data={'category':'urgence'})
   assert result.status == 200 and await result.json() == []
   result = await context.request.patch(base+'?id=eq.'+saved[0],headers=headers,data={'category':'inconnue'})
   assert result.status == 400
   result = await context.request.patch(base+'?id=eq.'+saved[0],headers=headers,data={'user_id':str(uuid.uuid4())})
   assert result.status == 403
   print('Catégorie inconnue et changement de propriétaire refusés OK')
   async def refuse(route):
    if route.request.method=='PATCH': await route.fulfill(status=500,json={'message':'Test classement refusé'})
    else: await route.continue_()
   await page.route('**/rest/v1/user_favorites*',refuse)
   await card.get_by_role('combobox',name='Catégorie',exact=True).select_option('urgence')
   await expect(page.get_by_role('alert')).to_contain_text('Les favoris n’ont pas pu être enregistrés ou chargés.')
   await expect(card.get_by_role('combobox',name='Catégorie',exact=True)).to_have_value('divers')
   await page.unroute('**/rest/v1/user_favorites*',refuse)
   await page.get_by_role('button',name='Réessayer',exact=True).click()
   await expect(card.get_by_role('combobox',name='Catégorie',exact=True)).to_be_enabled()
   print('Échec du classement signalé sans faux succès OK')
   await card.get_by_role('button',name='Retirer des favoris',exact=True).click()
   await expect(card).to_have_count(0)
   print('Retrait du favori classé OK')
  except Exception:
   print(await page.locator('body').aria_snapshot())
   await page.screenshot(path='/tmp/browser/favorite-categories/failure.png')
   raise
  finally:
   if headers and base:
    for id in saved: await context.request.delete(base+'?id=eq.'+id,headers=headers)
   await browser.close()

asyncio.run(main())
