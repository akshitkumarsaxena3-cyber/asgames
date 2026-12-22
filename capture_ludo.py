from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={"width": 430, "height": 920})
    page.goto('http://127.0.0.1:5000')
    page.wait_for_timeout(800)
    
    # Close any result modal if open
    page.evaluate("() => { const m = document.getElementById('result-modal'); if (m) m.classList.remove('active'); }")
    
    # Switch to Ludo
    page.evaluate("() => switchTab('ludo')")
    page.wait_for_timeout(600)
    page.screenshot(path='ludo_full_page.png', full_page=True)
    print('Screenshot taken: ludo_full_page.png')
    
    browser.close()
