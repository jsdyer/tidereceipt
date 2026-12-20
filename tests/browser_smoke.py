"""Exercise source data, filtering, evidence downloads and mobile layout in CI."""
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import os,json,shutil,tempfile,threading
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
def check_reader(page):
    """Displayed UTC hour and values must agree with the existing evidence rows."""
    def compare(index):
        cells = page.locator('#rows tr').nth(index).locator('td').all_inner_texts()
        assert page.inner_text('#stamp') == cells[0]
        assert page.inner_text('#predicted') == cells[1] + ' m'
        assert page.inner_text('#actual') == ('Pending' if cells[2] == 'Awaiting observation' else cells[2] + ' m')
        assert page.inner_text('#gap') == cells[3]
    compare(0)
    page.press('#hour', 'ArrowRight')
    compare(1)
    page.set_viewport_size({'width':320,'height':900})
    assert page.locator('.tide-tabs a:visible').count() == 3
    page.wait_for_function("document.querySelector('#chart svg').viewBox.baseVal.width < 320")
    compare(1)
    chart = page.locator('#chart svg')
    chart.click(position={'x':chart.bounding_box()['width'] - 8, 'y':50})
    compare(-1)
    page.select_option('#filter','pending')
    if page.locator('#rows tr').count():
        compare(0)
    else:
        assert page.locator('#reader').is_hidden()
    page.select_option('#filter','all')
    compare(0)
    page.set_viewport_size({'width':1280,'height':900})

def check_coasts(page, shots):
    page.click('.tide-tabs a[href="./coasts/"]')
    page.wait_for_selector("#plot path")
    assert page.input_value("#ca") == "07735"
    assert page.input_value("#nl") == "hoekvanholland"
    assert page.locator("#plot path").count() == 2
    for width in [320, 1280]:
        page.set_viewport_size({'width':width,'height':900})
        page.click("#days")
        page.click("#prev")
        assert page.input_value("#day") in page.url
        page.click("#hours")
        page.locator("#matches button").first.click()
        assert page.locator('#matches button[aria-pressed=true]').count() == 1
        page.click("#next")
        selected = page.url
        page.reload()
        page.wait_for_selector("#plot path")
        assert page.url == selected
        assert page.input_value("#nl") in selected
        page.click("#records summary")
        assert page.locator("#rows tr").count()==24
        assert page.locator("#proof a").count()>=2
        with page.expect_download() as download:
            page.click("#export")
        assert len(download.value.path().read_text().splitlines())==25
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.screenshot(path=str(shots/f'coasts-{width}.png'),full_page=True)
        page.click("#records summary")
    page.click('.tide-tabs a[href="../"]')
    page.wait_for_selector("#chart svg")

def check_noaa(page, shots):
    """No network dependency. Use the published examples to check the request flow."""
    history = json.loads((ROOT/'dist/us/history.json').read_text())
    calls = []
    def noaa(route):
        from urllib.parse import urlsplit, parse_qs
        query = parse_qs(urlsplit(route.request.url).query)
        product = query['product'][0]
        calls.append(product)
        key = 'water' if product == 'water_level' else 'tides'
        if query['station'] != ['8413320']:
            data = {'error': {'message':'Unavailable'}}
        else:
            data = history['replays']['8413320_2024-01-13_2024-01-13'][key]
        route.fulfill(json=data,headers={'Access-Control-Allow-Origin':'*'})
    page.route('https://api.tidesandcurrents.noaa.gov/**',noaa)
    for width in [320, 1280]:
        page.set_viewport_size({'width':width,'height':900})
        page.click('.tide-tabs a[href="./us/"]')
        page.wait_for_selector('#results')
        assert page.locator('.tide-tabs a:visible').count()==3
        assert page.inner_text('#diff')=='-2.843 m'
        assert 'above' in page.inner_text('#meaning')
        page.click('#gap')
        page.click('#shortcut')
        assert page.get_attribute('#gap','aria-pressed')=='true'
        page.click('#next')
        assert '01:30' in page.inner_text('#stamp')
        page.click('#jump')
        assert '01:24' in page.inner_text('#stamp')
        page.click('#levels')
        page.screenshot(path=str(shots/f'noaa-{width}.png'),full_page=True)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.click('#records summary')
        page.wait_for_selector('#rows tr')
        assert page.locator('#rows tr').count()==240
        with page.expect_download() as download:
            page.click('#export')
        assert len(download.value.path().read_text().splitlines())==481
        page.click('.tide-tabs a[href="../"]')
        page.wait_for_selector('#chart svg')
    assert not calls
    page.click('.tide-tabs a[href="./us/"]')
    page.wait_for_selector('#results')
    page.fill('#filter','bar harbor')
    assert page.input_value('#station')=='8413320'
    page.fill('#from','2024-01-13')
    page.fill('#to','2024-01-13')
    page.click('#load')
    page.wait_for_function("document.querySelector('#period').textContent.includes('NOAA lookup')")
    assert calls==['water_level','predictions']
    assert page.inner_text('#diff')=='-0.987 m'
    page.fill('#filter','9999999')
    page.click('#load')
    page.wait_for_selector('#status[data-error="true"]')
    assert 'Bar Harbor' in page.inner_text('#gauge')
    assert 'previous chart' in page.inner_text('#status')

def main():
    slug=json.loads((ROOT/'tool.json').read_text())['id'];shots=ROOT/'browser-checks';shots.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        shutil.copytree(ROOT/'dist',Path(temp)/slug)
        server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=temp));threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as p:
                browser=p.chromium.launch(executable_path=os.getenv("CHROME_BIN"));page=browser.new_page(viewport={'width':1280,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                page.goto(f'http://127.0.0.1:{server.server_port}/{slug}/');page.locator('#receipt option').first.wait_for(state='attached');page.locator('#rows tr').first.wait_for()
                assert page.locator('#chart svg').count()==1
                check_reader(page)
                with page.expect_download() as info:page.click('#export')
                download=info.value;assert download.suggested_filename.endswith('.csv')
                entities=page.locator('#entity option').count()
                if entities>1:page.select_option('#entity',index=1);assert page.locator('#rows tr').count()>0
                page.screenshot(path=str(shots/'desktop.png'),full_page=True)
                page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth');page.screenshot(path=str(shots/'mobile.png'),full_page=True)
                page.goto(f'http://127.0.0.1:{server.server_port}/{slug}/stations/')
                page.get_by_role('link',name='Saint John',exact=True).click()
                assert 'New Brunswick' in page.locator('main').inner_text()
                assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
                page.get_by_role('link',name='Compare saved predictions').click()
                page.locator('#rows tr').first.wait_for()
                assert page.locator('#entity').input_value()=='00065'
                assert page.locator('#station-summary').get_attribute('href')=='./stations/saint-john/'
                for code in ('00490', '07735'):
                    page.goto(f'http://127.0.0.1:{server.server_port}/{slug}/?station={code}')
                    page.locator('#rows tr').first.wait_for()
                    assert page.locator('#entity').input_value() == code
                    assert page.locator('#method a[href="/stormtracks/events/dorian-2019/"]').count() == 1
                check_coasts(page, shots)
                check_noaa(page, shots)
                assert not errors,errors;browser.close()
        finally:server.shutdown()
if __name__=='__main__':main()
