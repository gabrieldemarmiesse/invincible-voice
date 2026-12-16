import asyncio
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

SHOTS = Path('/tmp/browser/visible-choice-buttons')
SHOTS.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=15_000)
LONG_VOICE_NAME = 'V' * 80

async def check_target_sizes(page):
    sizes = await page.get_by_role('group').locator('button').evaluate_all(
        "buttons => buttons.filter(button => button.getBoundingClientRect().width > 0).map(button => ({name: button.textContent, height: button.getBoundingClientRect().height}))"
    )
    assert sizes, 'Aucun bouton de choix visible'
    assert all(item['height'] >= 48 for item in sizes), sizes

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await signed_in_context(browser, viewport={'width': 1280, 'height': 1800})
        page = await context.new_page()
        page.on('pageerror', lambda e: print('PAGEERROR:', e))
        page.on('console', lambda m: m.type == 'error' and print('CONSOLE ERROR:', m.text))

        async def voices(route):
            if route.request.method == 'GET':
                await route.fulfill(json={'voices': [
                    {'id': 'own-test', 'name': 'Voix personnelle test', 'description': 'Voix de démonstration', 'language': 'fr', 'own': True},
                    {'id': 'long-test', 'name': LONG_VOICE_NAME, 'description': None, 'language': 'fr', 'own': True},
                    {'id': 'fr-test', 'name': 'Voix française test', 'description': None, 'language': 'fr', 'own': False},
                    {'id': 'de-test', 'name': 'Deutsche Teststimme', 'description': None, 'language': 'de', 'own': False},
                ]})
            else:
                await route.continue_()

        await page.route('**/api/gradium-voices', voices)
        try:
            await page.goto('http://localhost:8080/parametres', wait_until='domcontentloaded')
            await expect(page.get_by_role('heading', name='Paramètres', exact=True)).to_be_visible()
            await expect(page.get_by_role('button', name='Enregistrer', exact=True)).to_be_visible()
            await expect(page.get_by_role('combobox')).to_have_count(0)
            print('Paramètres sans menu déroulant OK')

            ai_group = page.get_by_role('group', name='Service d’IA', exact=True)
            await ai_group.get_by_role('button', name='ChatGPT (OpenAI)', exact=True).click()
            await expect(ai_group.get_by_role('button', name='ChatGPT (OpenAI)', exact=True)).to_have_attribute('aria-pressed', 'true')
            await ai_group.get_by_role('button', name='Le Chat (Mistral)', exact=True).click()
            await expect(ai_group.get_by_role('button', name='Le Chat (Mistral)', exact=True)).to_have_attribute('aria-pressed', 'true')
            print('Choix visible du service IA OK')

            voice_group = page.get_by_role('group', name='Service de voix', exact=True)
            await voice_group.get_by_role('button', name='Kyutai (Gradium)', exact=True).click()
            await expect(voice_group.get_by_role('button', name='Kyutai (Gradium)', exact=True)).to_have_attribute('aria-pressed', 'true')
            own_voice = page.get_by_role('button', name='Voix personnelle test', exact=True)
            french_voice = page.get_by_role('button', name='Voix française test', exact=True)
            await expect(own_voice).to_be_visible()
            await expect(page.get_by_role('button', name='Deutsche Teststimme', exact=True)).to_be_visible()
            await expect(page.get_by_role('button', name=LONG_VOICE_NAME, exact=True)).to_be_visible()
            await french_voice.click()
            await expect(french_voice).to_have_attribute('aria-pressed', 'true')
            await own_voice.click()
            await expect(own_voice).to_have_attribute('aria-pressed', 'true')
            print('Choix visible du service et de la voix OK')

            await page.get_by_role('button', name='Créer ma voix', exact=True).click()
            language_group = page.get_by_role('group', name="Langue parlée dans l'enregistrement", exact=True)
            await expect(language_group.get_by_role('button')).to_have_count(5)
            await language_group.get_by_role('button', name='Deutsch', exact=True).click()
            await expect(language_group.get_by_role('button', name='Deutsch', exact=True)).to_have_attribute('aria-pressed', 'true')
            await page.get_by_role('button', name='Annuler', exact=True).click()
            print('Choix visible de la langue d’enregistrement OK')

            await page.set_viewport_size({'width': 390, 'height': 844})
            assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
            await check_target_sizes(page)
            voice_section = page.locator('section').filter(has=page.get_by_role('heading', name='Ma voix', exact=True))
            await voice_section.screenshot(path=str(SHOTS / 'parametres-voix-mobile.png'))
            ai_section = page.locator('section').filter(has=page.get_by_role('heading', name='Mon IA', exact=True))
            await ai_section.screenshot(path=str(SHOTS / 'parametres-ia-mobile.png'))
            print('Boutons de 48 px et paramètres sans débordement sur téléphone OK')

            await page.goto('http://localhost:8080/dire', wait_until='domcontentloaded')
            await expect(page.get_by_role('button', name='Tel quel', exact=True)).to_be_visible()
            await expect(page.get_by_role('combobox')).to_have_count(0)
            assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
            await check_target_sizes(page)
            await page.screenshot(path=str(SHOTS / 'dire-mobile.png'))
            print('Discussion Je veux te dire sans débordement OK')

            await page.goto('http://localhost:8080/ask', wait_until='domcontentloaded')
            await expect(page.get_by_role('button', name='Bref', exact=True)).to_be_visible()
            await expect(page.get_by_role('combobox')).to_have_count(0)
            assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
            await check_target_sizes(page)
            print('Discussion Demandez-moi sans débordement OK')
        except Exception:
            print('FAILED at', page.url)
            print(await page.locator('body').aria_snapshot())
            await page.screenshot(path=str(SHOTS / 'failure.png'))
            raise
        await browser.close()

asyncio.run(main())
