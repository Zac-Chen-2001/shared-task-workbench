"""Verify the local, simulated trial page. No live model requests."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base=Path('runtime').resolve()
with sync_playwright() as w:
    b=w.chromium.launch()
    c=b.new_context(locale='zh-CN',viewport={'width':1600,'height':1100})
    c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(('http://127.0.0.1:','file:///')) else r.abort())
    p=c.new_page()
    p.goto((base/'试用入口.html').as_uri())
    with c.expect_page() as tab:
        p.get_by_text('管理视角',exact=True).click()
    boss=tab.value
    expect(boss.locator('#title')).to_have_text('团队看板')
    expect(boss.locator('#create')).not_to_be_visible()
    expect(boss.locator('.card')).to_have_count(11)
    boss.screenshot(path=base/'独立看板.png',full_page=True)
    with c.expect_page() as tab:
        p.locator('a').click()
    web=tab.value
    nav=web.get_by_role('navigation',name='全局面板').get_by_role('button',name='团队任务',exact=True)
    nav.wait_for(timeout=20000)
    web.wait_for_timeout(2400)
    if web.get_by_text('继续',exact=True).count():web.get_by_text('继续',exact=True).first.click()
    nav.click()
    frame=web.frame_locator('iframe[title="团队任务"]')
    expect(frame.locator('#user')).to_contain_text('林川')
    web.wait_for_timeout(1500)
    if web.get_by_text('继续',exact=True).count():web.get_by_text('继续',exact=True).first.click()
    web.screenshot(path=base/'我的工作.png')
    frame.locator('[data-nav=team]').click()
    expect(frame.locator('.card')).to_have_count(11)
    expect(frame.locator('.doing')).to_contain_text('修复知识库引用错位')
    expect(frame.locator('.done .rail')).to_contain_text('已交付')
    expect(frame.locator('.done')).to_contain_text('待验收')
    web.wait_for_timeout(500)
    web.screenshot(path=base/'新版Web团队看板.png')
    print('PASS local entry > manager board + Harness > personal view > R&D board')
    b.close()
