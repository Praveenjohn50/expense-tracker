# Made-up families and figures only. Needs: wrangler dev on https://localhost:8799 with ADMIN_EMAILS:admin@example.com and MAIL_FROM:off
# (sending not set up: nobody is stopped). The confirmation itself is tested by test/confirm.py.
import random, subprocess, time, os
from datetime import date, timedelta
from playwright.sync_api import sync_playwright
random.seed(3); U='https://localhost:8799'; D='/tmp/files'; os.makedirs(D,exist_ok=True); SH='/tmp/shots'; os.makedirs(SH,exist_ok=True); run=str(int(time.time()))
def bank(name,salary,shops,transfer):
    o=['HDFC BANK Ltd.,,,,,','Account No : 50100123456789,,,,,','Date,Narration,Chq./Ref.No.,Withdrawal Amt.,Deposit Amt.,Closing Balance']; bal=50000
    def add(d,t,a):
        nonlocal bal; bal+=a; o.append(f'{d:%d/%m/%y},{t},,{f"{-a:.2f}" if a<0 else ""},{f"{a:.2f}" if a>0 else ""},{bal:.2f}')
    for m in range(6,12):
        d=lambda x:date(2026,m,x); add(d(1),'RENT EXAMPLE',-9000)
        for i in range(8): add(d(2+i*2),random.choice(shops),-random.randint(40,900))
        add(d(25),'SALARY EXAMPLE LTD',salary); add(d(26),transfer,-2000)
    open(f'{D}/{name}.csv','w').write('\n'.join(o))
bank('hdfcbank_shared',75000,['BIGBASKET','DMART','OLA','NETFLIX.COM','RESTAURANT EXAMPLE','Unknown Traders','APOLLO PHARMACY'],'TRANSFER TO SAVINGS')
o=['Kotak Mahindra Bank,,,','Account No 5556667778,,,','Date,Description,Amount,Dr / Cr,Balance']; b=0
for m in range(6,12): b+=2000; x=date(2026,m,26); o.append(f'{x:%d-%m-%Y},TRANSFER IN,"2,000.00",CR,"{b:,.2f}"')
open(f'{D}/savings.csv','w').write('\n'.join(o))
# must be turned away
open(f'{D}/swedish.csv','w').write('Kontonummer: 123 456 789;;;;\nReskontradatum;Transaktionsdatum;Text;Belopp;Saldo\n2026-11-02;2026-11-02;ICA;-120,00;5000,00\n')
open(f'{D}/revolut.csv','w').write('Type,Completed Date,Description,Amount,Currency,Balance\nCARD,2026-11-02,Shop,-12.00,EUR,50.00\n')
# in India, although it mentions another country
open(f'{D}/nre.csv','w').write('ICICI Bank NRE account,,,\nAddress: Gothenburg Sweden,,,\nDate,Remarks,Withdrawal Amount (INR ),Deposit Amount (INR ),Balance (INR )\n02/11/2026,SEB TRANSFER SEK,,"1,00,000.00","1,00,000.00"\n')
o=['Account Number : 00000012345678901','State Bank of India','','Txn Date\tValue Date\tDescription\tRef No./Cheque No.\tDebit\tCredit\tBalance']; b=100000
for m in range(6,12):
    for dd,t,db,cr in((5,'UPI/DR/123456789/SWIGGY/HDFC/x',850,0),(7,'NACH EMI HOME LOAN',21500,0),(9,'UPI/DR/22222222/AIRTEL/x',499,0),(12,'WISE INWARD',0,60000),(15,'UPI/DR/33333333/AMAZON/x',2199,0)):
        b+=cr-db; s=date(2026,m,dd).strftime('%d %b %Y'); o.append(f'{s}\t{s}\t{t}\t\t{f"{db:,.2f}" if db else ""}\t{f"{cr:,.2f}" if cr else ""}\t{b:,.2f}')
open(f'{D}/sbi.xls','w').write('\n'.join(o))
open(f'{D}/odd.csv','w').write('Quand;Quoi;Combien\n03/11/2026;Marché;45,50\n04/11/2026;Train;12,00\n05/11/2026;Cinéma;20,00\n')
def api(g,path,body=None): return g.evaluate("async([p,b])=>{const r=await fetch('/api/'+p,b?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)}:{});return [r.status,await r.json()]}",[path,body])
def d1(q): subprocess.run(['npx','wrangler','d1','execute','expense-tracker-accounts','--local','--command',q],check=True,capture_output=True,cwd='/home/claude/expense-tracker')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    def page(w=1500,h=950,st=None):
        c=b.new_context(viewport=dict(width=w,height=h),ignore_https_errors=True,color_scheme='dark',storage_state=st,accept_downloads=True); g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'status of 4' not in m.text else None); return g
    def fill(g,**k):
        for n,v in k.items(): (g.select_option if n in('startDay',) else g.fill)(f'[name={n}]',v)
    def signup(g,mail,**k):
        g.goto(U+'/app#start'); g.wait_for_selector('[name=pw2]'); fill(g,name='Asha',email=mail,pw='longpassword1',pw2='longpassword1',**k); g.check('[name=agree]'); g.click('.main'); g.wait_for_selector('dialog .code'); c=g.inner_text('dialog .code'); g.click('dialog .btn.main'); g.wait_for_timeout(300); return c
    nav=lambda g,t:(g.locator('nav.tabs button',has_text=t).first.click(),g.wait_for_timeout(100))
    g=page(); g.goto(U); g.screenshot(path=SH+'/home.png',full_page=True)
    A=f'a{run}@example.com'; rec=signup(g,A,people='Ravi',startDay='25'); print('signed up; code',bool(rec)); assert not g.locator('text=Currency').count()
    g.set_input_files('input[type=file]',[f'{D}/swedish.csv',f'{D}/revolut.csv']); g.wait_for_selector('dialog li'); t=g.locator('dialog li').all_inner_texts(); print('refused',t); assert len(t)==2 and all('outside India' in x for x in t); assert not g.locator('text=Which accounts').count(); g.keyboard.press('Escape'); g.wait_for_timeout(200)
    g.set_input_files('input[type=file]',[f'{D}/nre.csv']); g.wait_for_selector('text=Which accounts'); print('NRE account accepted:',g.locator('section.card p').first.inner_text()); g.click('text=Cancel')
    g.set_input_files('input[type=file]',[f'{D}/hdfcbank_shared.csv',f'{D}/savings.csv',f'{D}/sbi.xls']); g.wait_for_selector('text=Which accounts'); print(g.locator('section.card p').all_inner_texts()); print('currencies',[x.input_value() for x in g.locator('section.card select').all()[:0]]); g.screenshot(path=SH+'/files.png',full_page=True)
    g.click('text=Continue'); g.wait_for_selector('text=Check the rows'); print(g.locator('.card p').first.inner_text(),'|',g.inner_text('#left')); g.screenshot(path=SH+'/review.png',full_page=True)
    g.locator('.rev',has_text='Unknown Traders').locator('select').select_option('Shopping'); g.click('text=Save rows'); g.wait_for_selector('.tiles'); print('DASH',g.inner_text('.tiles').replace('\n',' ')); g.screenshot(path=SH+'/dash.png',full_page=True)
    g.locator('.ring button.line').first.click(); print(g.inner_text('h1'),'|',g.locator('.list strong').first.inner_text()); g.screenshot(path=SH+'/rows.png'); g.click('text=Back to Dashboard'); g.wait_for_timeout(200)
    assert not g.locator('.curseg').count(); g.locator('.seg button',has_text='Year').click(); print('YEAR',g.inner_text('.tiles').replace('\n',' ')); g.screenshot(path=SH+'/year.png',full_page=True)
    nav(g,'Statements'); g.screenshot(path=SH+'/sheet.png'); nav(g,'Settings'); g.screenshot(path=SH+'/set.png',full_page=True)
    with g.expect_download() as dl: g.click('text=Download everything')
    dl.value.save_as('/tmp/export.xlsx')
    nav(g,'Upload'); g.set_input_files('input[type=file]',[f'{D}/hdfcbank_shared.csv',f'{D}/sbi.xls']); g.wait_for_selector('text=Which accounts'); print('remembered accounts',[g.locator('section.card select').nth(i).evaluate('e=>e.selectedOptions[0].text') for i in (0,)]); g.click('text=Continue'); print('again:',g.inner_text('main h1'),g.locator('main p').last.inner_text()); g.click('text=Done')
    g.set_input_files('input[type=file]',[f'{D}/odd.csv']); g.wait_for_selector('.map'); print('unknown bank: continue disabled',g.locator('text=Continue').is_disabled())
    for i,v in((0,'date'),(1,'text'),(2,'amount')): g.locator('.map select').nth(i).select_option(v); g.wait_for_timeout(80)
    g.locator('.check',has_text='without a minus').locator('input').check(); g.wait_for_timeout(80); print(g.locator('section.card p').first.inner_text()); g.click('text=Cancel')
    r=api(g,'data')[1]; ids=[t['id'] for t in r['tx']]; assert r['settings']['currency']=='INR' and {a['currency'] for a in r['accounts']}=={'INR'}
    for what,body in (('save',{'t':'accounts','rows':[{'id':'k1','name':'Kr','currency':'SEK'}]}),('save',{'t':'budgets','rows':[{'id':'b1','category':'House','currency':'EUR','amount':1}]}),('setting',{'k':'currency','v':'SEK'}),('setting',{'k':'country','v':'SE'}),('import',{'id':'i1','rows':[],'accounts':[{'id':'k2','name':'Kr','currency':'SEK'}]})): c=api(g,what,body); print('server refuses',what,c); assert c[0]==400
    nav(g,'Settings'); i=g.locator('[aria-label="Budget for Housing"]'); i.fill('1,00,000.50'); i.press('Tab'); g.wait_for_timeout(300); assert [x['amount'] for x in api(g,'data')[1]['budgets']]==[10000050]
    print('rows A',len(ids),'sum',sum(t['amount'] for t in r['tx']))
    # another customer tries A's ids
    x=page(); signup(x,f'b{run}@example.com'); print('B sees',len(api(x,'data')[1]['tx'])); print('B deletes A',api(x,'delete',{'t':'tx','ids':ids[:50]})[0]); print('A still',len(api(g,'data')[1]['tx'])); print('B admin',api(x,'admin')[0]); print('B bad table',api(x,'delete',{'t':'settings','ids':['a']})); print('B junk',api(x,'save',{'t':'tx','rows':[{'id':"a'",'account':'x'}]}))
    print('cross-origin',subprocess.run(['curl','-sk','-X','POST','-H','content-type: application/json','-H','origin: https://evil.example','-d','{}',U+'/api/login'],capture_output=True,text=True).stdout)
    code=api(g,'invite',{})[1]['code']; y=page(390,844); y.goto(U+'/app#join'); y.wait_for_selector('[name=code]'); fill(y,code=code,name='Ravi',email=f'r{run}@example.com',pw='longpassword2',pw2='longpassword2'); y.check('[name=agree]'); y.click('.main'); y.wait_for_selector('dialog .code'); y.click('dialog .btn.main'); y.wait_for_timeout(300); print('invited sees',len(api(y,'data')[1]['tx']),'can invite',api(y,'invite',{})[0]); nav(y,'Dashboard'); y.wait_for_timeout(200); y.screenshot(path=SH+'/phone.png',full_page=True); print('phone overflow',y.evaluate('document.documentElement.scrollWidth-innerWidth')); nav(y,'Rows'); print('rows overflow',y.evaluate('document.documentElement.scrollWidth-innerWidth')); nav(y,'Statements'); print('st overflow',y.evaluate('document.documentElement.scrollWidth-innerWidth'))
    z=page(); z.goto(U+'/app#join'); z.wait_for_selector('[name=code]'); fill(z,code=code,name='X',email=f'z{run}@example.com',pw='longpassword2',pw2='longpassword2'); z.check('[name=agree]'); z.click('.main'); z.wait_for_selector('.err:not(:empty)'); print('reused code:',z.inner_text('.err'))
    z.goto('about:blank'); z.goto(U+'/app'); z.click('text=Forgot'); fill(z,code=rec,email=A,pw='newpassword99',pw2='newpassword99'); z.click('.main'); z.wait_for_selector('dialog .code'); print('recovered; old session',api(g,'data')[0]); g=z; g.click('dialog .btn.main'); g.wait_for_timeout(200)
    d1(f"UPDATE families SET trial_ends = 1000 WHERE id = (SELECT family_id FROM users WHERE email = '{A}')"); print('expired write',api(g,'setting',{'k':'startDay','v':1}),'read',api(g,'data')[0])
    q=page(); signup(q,f'admin{run}@example.com'); d1(f"UPDATE users SET email='admin@example.com' WHERE email='admin{run}@example.com' AND NOT EXISTS (SELECT 1 FROM users WHERE email='admin@example.com')"); n=api(q,'admin')[0]; assert n==404,'an unconfirmed address must not open the Customers page'; d1("UPDATE users SET verified_at=1 WHERE email='admin@example.com'"); fam=api(q,'admin'); print('admin',fam[0]); assert fam[0]==200 
    if fam[0]==200:
        fid=[f for f in fam[1]['families'] if f['email']==A][0]['id']; print('paid',api(q,'admin/paid',{'id':fid,'note':'test'})[0],'write now',api(g,'setting',{'k':'startDay','v':1})[0]); q.reload(); q.wait_for_selector('nav.tabs'); nav(q,'Customers'); q.wait_for_timeout(300); q.screenshot(path=SH+'/admin.png'); print('no figures in admin',set(fam[1]['families'][0]))
    g.reload(); g.wait_for_selector('nav.tabs'); nav(g,'Settings'); g.click('text=Delete the account'); g.fill('dialog [name=pw]','newpassword99'); g.fill('dialog [name=sure]','DELETE'); g.click('dialog .btn.main'); g.wait_for_timeout(2500); print('closed',api(g,'data')[0],'member',api(y,'data')[0])
    print('ERRORS',errs); assert not errs; b.close()
