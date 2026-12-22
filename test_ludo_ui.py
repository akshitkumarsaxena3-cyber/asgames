from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()
    page.goto('http://127.0.0.1:5000')
    
    # Listen to console
    page.on("console", lambda msg: print(f"[CONSOLE {msg.type}] {msg.text}"))
    page.on("pageerror", lambda err: print(f"[PAGE ERROR] {err}"))

    # Login
    page.click('#header-login-btn')
    page.fill('#auth-phone', '03001112233')
    page.fill('#auth-password', 'secretpass786')
    page.click('#auth-submit-btn')
    page.wait_for_timeout(1000)

    # Click Ludo
    page.click("button[data-tab='ludo']")
    page.wait_for_timeout(500)
    
    # Click Start Match
    page.click('#ludo-start-btn')
    page.wait_for_timeout(2000)
    
    page.screenshot(path='ludo_active_arena.png')
    print('Screenshot saved: ludo_active_arena.png')
    
    # Inspect tokens
    tokens = page.query_selector_all('.ludo-token')
    print('Tokens count in DOM:', len(tokens))
    for t in tokens:
        print('Token:', t.get_attribute('class'), t.get_attribute('id'), 'Visible:', t.is_visible())
        
    browser.close()
