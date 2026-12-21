"""Exercises the actual chat composer with a fixed local test adapter."""
import re, sys, time, json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
folder=Path(sys.argv[1])
with sync_playwright() as w:
    browser=w.chromium.launch()
    p=browser.new_page(locale='zh-CN',viewport={'width':1490,'height':960})
    p.set_default_timeout(12000)
    expect.set_options(timeout=9000)
    p.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:') else r.abort())
    for _ in range(300):
        log=folder/'web.log'
        address=re.search(r'http://127.0.0.1:4348/\S+',log.read_text(encoding='utf8')) if log.exists() else None
        if address:break
        time.sleep(.2)
    assert address
    try:
        p.goto(address.group(0))
        p.get_by_role('button',name='团队任务',exact=True).first.wait_for(timeout=18000)
        try:p.get_by_text('继续',exact=True).first.click(timeout=5000)
        except Exception:pass
        composer=p.locator('[data-composer-input][contenteditable="true"]').first
        if not composer.is_visible():
            p.get_by_role('button',name='添加工作区',exact=True).click()
            d=p.get_by_role('dialog',name='选择工作区目录')
            d.get_by_role('button',name='编辑路径').click()
            path=d.get_by_role('textbox',name='编辑路径')
            path.fill(str(folder/'trial-web-lin'/'workspace'))
            path.press('Enter')
            d.get_by_role('button',name='打开',exact=True).click()
        viewer=browser.new_page()
        viewer.goto('http://127.0.0.1:4347/')
        viewer.locator('#code').fill(json.loads((folder/'members/viewer.local.json').read_text(encoding='utf8'))['web'])
        viewer.get_by_role('button',name='进入团队看板').click()
        expect(viewer.locator('#shell')).to_be_visible()
        for title,label,reply,count in [('知识库引用回归','确认共享','离线测试已发布',0),('接口超时复现','仅留草稿','离线测试已留稿',1)]:
            p.bring_to_front()
            composer.click()
            p.keyboard.insert_text('帮我录入研发组共享需求「'+title+'」，由我负责。')
            expect(composer).to_contain_text(title)
            p.wait_for_timeout(450)
            p.keyboard.press('Enter')
            p.get_by_text('向 AI 研发组共享此次变更',exact=False).first.wait_for()
            expect(viewer.locator('.card')).to_have_count(count)
            expect(p.get_by_text('操作人 林川',exact=False).first).to_contain_text('负责人 林川')
            p.screenshot(path=folder/('approval-'+str(count)+'.png'))
            p.get_by_text(label,exact=True).first.click()
            p.get_by_role('button',name='提交',exact=True).click()
            p.get_by_text(reply,exact=False).first.wait_for()
            expect(viewer.locator('.card')).to_have_count(1)
            expect(viewer.locator('.card')).to_contain_text('知识库引用回归')
        p.get_by_role('button',name='团队任务',exact=True).first.click()
        mine=p.frame_locator('iframe[title="团队任务"]')
        expect(mine.locator('#view')).to_contain_text('待我确认 · 1')
        expect(mine.locator('#view')).to_contain_text('接口超时复现')
        print('PASS offline responses > real chat approval and rejection > dashboard and private draft')
    except Exception:
        p.screenshot(path=folder/'chat-debug.png')
        raise
    finally:
        browser.close()
