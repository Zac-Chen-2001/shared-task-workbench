"""Local dashboard acceptance. Use a new mock database and no external sites."""
import json
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

runtime = Path('runtime').resolve()
runtime.mkdir(exist_ok=True)
work = Path(tempfile.mkdtemp(dir=runtime, prefix='dashboard-'))
origin = 'http://127.0.0.1:4357'
fixture = """
import {service} from './server.mjs'
const {server,host,port}=service({dir:process.argv[1],port:4357})
server.listen(port,host,()=>console.log('ready'))
"""
node = subprocess.check_output(['node','-p','process.execPath'],encoding='utf8').strip()
server = subprocess.Popen([node,'--input-type=module','-e',fixture,str(work)], stdout=subprocess.PIPE)
errors = []

def open_page(user, path, width=1480):
    page = browser.new_page(locale='zh-CN', viewport={'width':width,'height':1060})
    page.on('pageerror',lambda e:errors.append(e.name))
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
    page.goto(origin+path)
    expect(page.locator('#shell')).to_be_hidden()
    expect(page.locator('#view')).to_be_empty()
    page.locator('#code').fill(json.loads((work/'members'/(user+'.local.json')).read_text(encoding='utf8'))['web'])
    page.locator('#loginForm button').click()
    expect(page.locator('#shell')).to_be_visible()
    return page

def fits(page):
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    assert page.evaluate('!document.querySelector("dialog[open]") || document.querySelector("dialog").scrollWidth<=document.querySelector("dialog").clientWidth')

try:
    assert server.stdout.readline().strip()==b'ready'
    with sync_playwright() as w:
        browser=w.chromium.launch()
        expect.set_options(timeout=7000)
        boss=open_page('viewer','/dashboard?from=chat#ignore')
        expect(boss.locator('#title')).to_have_text('团队总览')
        expect(boss.locator('#create')).to_be_hidden()
        expect(boss.locator('[data-metric=blocked] strong')).to_have_text('2')
        expect(boss.locator('[data-metric=review] strong')).to_have_text('2')
        expect(boss.locator('.member-line')).to_have_count(4)
        expect(boss.locator('.dash-grid')).to_contain_text('等待后端确认游标接口')
        boss.screenshot(path=runtime/'团队总览.png',full_page=True)
        for width in [320,390,740,950,1480]:
            boss.set_viewport_size({'width':width,'height':970})
            fits(boss)
            if width==390:boss.screenshot(path=runtime/'总览手机.png')
        boss.context.grant_permissions(['clipboard-read','clipboard-write'])
        boss.locator('#share').click()
        assert boss.evaluate('navigator.clipboard.readText()')==origin+'/dashboard'
        boss.locator('[data-metric=review]').click()
        expect(boss.locator('.card')).to_have_count(2)
        boss.locator('.card[data-open="2"]').click()
        expect(boss).to_have_url(origin+'/tasks/2')
        expect(boss.locator('dialog')).to_contain_text('待验收')
        expect(boss.locator('dialog')).to_contain_text('已合并')
        expect(boss.locator('[data-act=accept]')).to_have_count(0)
        boss.locator('[data-act=copy-task]').click()
        assert boss.evaluate('navigator.clipboard.readText()')==origin+'/tasks/2'
        boss.go_back()
        expect(boss.locator('dialog')).to_be_hidden()
        expect(boss.locator('.card')).to_have_count(2)
        boss.go_forward()
        expect(boss.locator('dialog')).to_be_visible()
        boss.keyboard.press('Escape')
        expect(boss).to_have_url(origin+'/dashboard?from=chat#ignore')
        boss.reload()
        expect(boss.locator('.member-line')).to_have_count(4)
        boss.locator('[data-owner=lin]').click()
        expect(boss.locator('[data-filter=lin]')).to_have_class('person active')
        boss.locator('#search').fill('#11')
        boss.locator('.card').click()
        boss.locator('.close').click()
        expect(boss.locator('#search')).to_have_value('#11')
        expect(boss.locator('.card')).to_have_count(1)
        boss.locator('nav [data-nav=dashboard]').click()
        viewer=open_page('viewer','/tasks/11?source=test')
        expect(viewer.locator('.standalone h2')).to_have_text('修复知识库引用错位')
        expect(viewer.locator('[data-act=progress]')).to_have_count(0)
        viewer.reload()
        expect(viewer.locator('.standalone h2')).to_have_text('修复知识库引用错位')
        viewer.screenshot(path=runtime/'独立任务.png',full_page=True)
        viewer.evaluate("Object.defineProperty(navigator,'clipboard',{value:undefined})")
        viewer.locator('[data-act=copy-task]').click()
        expect(viewer.locator('#manual-link')).to_have_value(origin+'/tasks/11')
        viewer.set_viewport_size({'width':360,'height':800})
        fits(viewer)
        lin=open_page('lin','/tasks/11',390)
        fits(lin)
        lin.locator('[data-act=progress]').click()
        lin.locator('[name=note]').fill('已补 12 条回归样例，等待复核')
        lin.locator('#edit .primary').click()
        expect(lin.locator('.standalone h2')).to_have_text('修复知识库引用错位')
        expect(viewer.locator('.standalone')).to_contain_text('已补 12 条回归样例')
        expect(boss.locator('.dash-grid')).to_contain_text('已补 12 条回归样例')
        viewer.locator('.close').click()
        expect(viewer).to_have_url(origin+'/dashboard')
        viewer.locator('#share').click()
        expect(viewer.locator('#manual-link')).to_have_value(origin+'/dashboard')
        viewer.locator('.close').click()
        boss.goto(origin+'/tasks/99999')
        expect(boss.locator('dialog')).to_contain_text('找不到任务 #99999')
        boss.locator('.close').click()
        expect(boss).to_have_url(origin+'/dashboard')
        boss.locator('nav [data-nav=report]').click()
        boss.locator('[data-act=copy]').click()
        text=boss.evaluate('navigator.clipboard.readText()')
        if boss.locator('.report').count():assert origin+'/tasks/' in text
        boss.locator('#logout').click()
        expect(boss.locator('#view')).to_be_empty()
        boss.go_back()
        expect(boss.locator('#login')).to_be_visible()
        expect(boss.locator('dialog')).to_be_hidden()
        browser.close()
        assert not errors,errors
        print('PASS dashboard, viewer, link copy and fallback, task URL, navigation, refresh, responsive layout and live updates')
finally:
    server.terminate()
    server.wait(timeout=8)
