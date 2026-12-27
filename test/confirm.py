# E-mail confirmation. Made-up people only. Needs wrangler dev on https://localhost:8799 (no MAIL_FROM override) with its output in the file given as argument.
# wrangler does not send anything locally: it writes each e-mail to a file and logs the path.
import re, sys, time, subprocess
from playwright.sync_api import sync_playwright
LOG=sys.argv[1]; U='https://localhost:8799'; run=str(int(time.time())); SH='/tmp/shots'
def mails(to):
    s=re.sub(r'\x1b\[[0-9;]*m','',open(LOG).read()); return [open(m[1]).read() for m in re.finditer(r'To: (?:.*<)?'+re.escape(to)+r'>?\n(?:.*\n){0,6}?.*Text: (\S+)',s)]
code=lambda to: re.search(r'\b(\d{6})\b',mails(to)[-1])[1]
def api(g,path,body=None): return g.evaluate("async([p,b])=>{const r=await fetch('/api/'+p,b?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)}:{});return [r.status,await r.json()]}",[path,body])
def d1(q): subprocess.run(['npx','wrangler','d1','execute','expense-tracker-accounts','--local','--command',q],check=True,capture_output=True)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    def page(w=390,h=844):
        g=b.new_context(viewport=dict(width=w,height=h),ignore_https_errors=True).new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'status of 4' not in m.text else None); return g
    def signup(g,mail,tick=True):
        g.goto(U+'/app#start'); g.wait_for_selector('[name=pw2]')
        for n,v in dict(name='Asha',email=mail,pw='longpassword1',pw2='longpassword1').items(): g.fill(f'[name={n}]',v)
        if tick: g.check('[name=agree]')
        g.click('.main')
    g=page(); A=f'c{run}@example.com'; signup(g,A,False); g.wait_for_timeout(1500); assert not mails(A) and api(g,'me')[1]['me'] is None; g.screenshot(path=SH+'/signup.png',full_page=True)
    r=api(g,'signup',{'email':A,'name':'X','key':'a'*64}); print('no consent',r); assert r[0]==400
    g.check('[name=agree]'); g.click('.main'); g.wait_for_selector('dialog .code'); g.click('dialog .btn.main'); g.wait_for_selector('text=Confirm your e-mail'); g.wait_for_timeout(300); g.screenshot(path=SH+'/confirm.png')
    print(mails(A)[-1])
    for path,body in (('data',None),('invite',{}),('save',{'t':'people','rows':[]}),('admin',None),('password',{'oldKey':'a'*64,'newKey':'b'*64})): x=api(g,path,body)[0]; assert x==428,(path,x)
    good=code(A); bad='000000' if good!='000000' else '111111'
    g.fill('[name=code]',bad); g.click('.main'); g.wait_for_selector('.err:not(:empty)'); print('wrong:',g.inner_text('.err'))
    for _ in range(4): assert api(g,'confirm',{'code':bad})[0]==403
    assert api(g,'confirm',{'code':good})[0]==403, 'five wrong tries must end the code'
    g.click('text=Send a new code'); g.wait_for_timeout(800); assert len(mails(A))==2; old=code(A)
    # a mistyped address is corrected; the old code stops working
    B=f'd{run}@example.com'; g.click('text=Use another address'); g.fill('dialog [name=email]',B); g.fill('dialog [name=pw]','wrongpassword'); g.click('dialog .btn.main'); g.wait_for_selector('dialog .err:not(:empty)'); print('change with wrong password:',g.inner_text('dialog .err')); g.fill('dialog [name=pw]','longpassword1'); g.click('dialog .btn.main'); g.wait_for_selector(f'text={B}'); g.wait_for_timeout(300)
    assert api(g,'confirm',{'code':old})[0]==403 or old==code(B)
    g.reload(); g.wait_for_selector('text=Confirm your e-mail'); g.fill('[name=code]',code(B)); g.click('.main'); g.wait_for_selector('nav.tabs'); assert api(g,'data')[0]==200; print('confirmed',api(g,'me')[1]['me']['verified'])
    assert api(g,'confirm/send',{})[0]==400 and api(g,'email',{'email':'admin@example.com','oldKey':'a'*64,'newKey':'a'*64})[0]==400
    g.locator('nav.tabs button',has_text='Settings').click(); g.wait_for_timeout(200); assert 'This address is confirmed.' in g.inner_text('main'); assert g.locator('main a[href="/privacy"]').count()==1
    # signing in again with the new address
    h=page(); h.goto(U+'/app'); h.fill('[name=email]',B); h.fill('[name=pw]','longpassword1'); h.click('.main'); h.wait_for_selector('nav.tabs'); assert len(mails(B))==1
    # another login that waits cannot use this one's code; an expired code is refused; sending is limited
    k=page(); C=f'e{run}@example.com'; signup(k,C); k.wait_for_selector('dialog .code'); c=code(C); d1(f"UPDATE codes SET expires_at=1 WHERE user_id=(SELECT id FROM users WHERE email='{C}')"); x=api(k,'confirm',{'code':c}); print('expired:',x); assert x[0]==403
    s=[api(k,'confirm/send',{})[0] for _ in range(5)]; print('sending limit',s); assert s==[200]*4+[429]
    # an account from before sending worked is asked the next time the app opens, once a day at most
    d1(f"UPDATE users SET verified_at=NULL, check_at=NULL WHERE email='{B}'"); d1(f"DELETE FROM attempts"); h.reload(); h.wait_for_selector('text=Confirm your e-mail'); assert len(mails(B))==2; h.reload(); h.wait_for_timeout(800); assert len(mails(B))==2; print('older account is asked later')
    for n in ('terms','privacy'):
        for w,v in ((390,844),(1200,900)): t=page(w,v); t.goto(f'{U}/{n}'); t.wait_for_timeout(300); assert t.evaluate('document.documentElement.scrollWidth<=innerWidth'); t.screenshot(path=f'{SH}/{n}{w}.png',full_page=w==390)
    t.goto(U+'/'); t.click('footer >> text=Terms'); assert t.inner_text('h1')=='Terms'
    print('ERRORS',errs); assert not errs; b.close()
