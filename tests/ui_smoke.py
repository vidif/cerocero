# Recorrido automático de pantallas (Playwright). Uso: python3 tests/ui_smoke.py http://localhost:8765
import asyncio
from playwright.async_api import async_playwright
import sys
B=(sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8765') + '/index.html'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); errs=[]
        ctx = await b.new_context(viewport={'width': 1366, 'height': 900})
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        await page.goto(B); await page.wait_for_timeout(400)
        await page.click('[data-act=cuenta-demo]'); await page.wait_for_timeout(300); await page.check('#consent'); await page.click('[data-act=onb-demo]'); await page.wait_for_timeout(400)
        # temas
        for t in ['elegante','vibrante']:
            await page.goto(B+'#perfil'); await page.wait_for_timeout(200)
            await page.click(f'[data-act=set-tema][data-v={t}]'); await page.wait_for_timeout(300)
            await page.goto(B+'#inicio'); await page.wait_for_timeout(400)
            await page.screenshot(path=f'/tmp/t_{t}.png')
            await page.goto(B+'#deudas'); await page.wait_for_timeout(300)
            await page.screenshot(path=f'/tmp/t_{t}_deudas.png')
        # detalle deuda + pagar
        await page.goto(B+'#deudas'); await page.wait_for_timeout(300)
        await page.click('tr[data-act=ver-deuda] >> nth=0'); await page.wait_for_timeout(300)
        await page.screenshot(path='/tmp/x_sheet.png')
        await page.click('#dlg [data-act=pagar] >> nth=0'); await page.wait_for_timeout(300)
        await page.click('#dlg button[type=submit]'); await page.wait_for_timeout(300)
        err_txt = await page.locator('#dlg .ferr:not([hidden])').all_inner_texts()
        print('pago futuro error:', err_txt)
        await page.keyboard.press('Escape'); await page.wait_for_timeout(200)
        # tarjeta revolvente
        await page.click('[data-act=nueva-deuda] >> nth=0'); await page.wait_for_timeout(300)
        await page.fill('#dlg [name=alias]','Tarjeta Azul')
        await page.select_option('#dlg [name=calendario]','revolvente')
        await page.fill('#dlg [name=saldoCapital]','12000')
        await page.fill('#dlg [name=tasaAnual]','70')
        await page.fill('#dlg [name=cuota]','1500')
        await page.screenshot(path='/tmp/x_rev_form.png')
        await page.click('#dlg button[type=submit]'); await page.wait_for_timeout(400)
        print('dialog open after rev:', await page.evaluate("document.querySelector('#dlg').open"))
        await page.click('tr[data-act=ver-deuda]:has-text("Tarjeta Azul")'); await page.wait_for_timeout(300)
        print('rev sheet:', (await page.locator('#dlg .callout').inner_text())[:160])
        await page.keyboard.press('Escape')
        # préstamo detalle + simular
        await page.goto(B+'#prestamos'); await page.wait_for_timeout(300)
        await page.click('tr[data-act=ver-credito] >> nth=0'); await page.wait_for_timeout(300)
        await page.click('#dlg [data-act=simular-credito]'); await page.wait_for_timeout(400)
        await page.screenshot(path='/tmp/x_cred.png')
        await page.keyboard.press('Escape')
        # meta programar
        await page.goto(B+'#metas'); await page.wait_for_timeout(300)
        await page.click('[data-act=programar-meta] >> nth=0'); await page.wait_for_timeout(400)
        print('programada pill:', await page.locator('.goal .pill.ok').count())
        # mision avance gasto evitado excede
        await page.goto(B+'#misiones'); await page.wait_for_timeout(300)
        if await page.locator('[data-act=aceptar-mision]').count():
            await page.click('[data-act=aceptar-mision]'); await page.wait_for_timeout(300)
        await page.click('[data-act=avance] >> nth=0'); await page.wait_for_timeout(300)
        await page.select_option('#dlg [name=tipo]','gasto_evitado')
        await page.fill('#dlg [name=monto]','99999')
        await page.click('#dlg button[type=submit]'); await page.wait_for_timeout(300)
        print('gasto evitado err:', await page.locator('#dlg .ferr:not([hidden])').all_inner_texts())
        await page.keyboard.press('Escape')
        # inicio mobile vibrante
        m = await b.new_context(viewport={'width': 390, 'height': 844})
        mp = await m.new_page()
        await mp.goto(B); await mp.wait_for_timeout(300)
        await mp.evaluate("localStorage.setItem('cero.tema','vibrante')")
        await mp.reload(); await mp.wait_for_timeout(300)
        await mp.click('[data-act=cuenta-demo]'); await mp.wait_for_timeout(300); await mp.check('#consent'); await mp.click('[data-act=onb-demo]'); await mp.wait_for_timeout(400)
        await mp.screenshot(path='/tmp/t_vib_m.png')
        print('ERRS', errs)
        await b.close()
asyncio.run(main())
