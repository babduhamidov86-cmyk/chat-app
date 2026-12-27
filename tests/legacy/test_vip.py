#!/usr/bin/env python3
import json, sqlite3, time, urllib.request, urllib.error, uuid, sys, os
_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_TESTRUN = os.environ.get("CHAT_TESTRUN_DIR") or os.path.join(_ROOT, ".testrun")
BASE=os.environ.get("TEST_BASE", "http://127.0.0.1:8001"); DB=os.environ.get("TEST_DB") or os.path.join(_TESTRUN, "messenger.db")
passed=failed=0
def check(n,c,x=""):
    global passed,failed
    if c: passed+=1; print("  ✔",n)
    else: failed+=1; print("  ✘",n,x)
def http(method,path,data=None,token=None,headers=None):
    h=dict(headers or {}); h.setdefault("CF-Connecting-IP","198.18.9.9")
    if token: h["X-Token"]=token
    body=None
    if data is not None: body=json.dumps(data).encode(); h["Content-Type"]="application/json"
    req=urllib.request.Request(BASE+path,data=body,headers=h,method=method)
    try:
        with urllib.request.urlopen(req) as r:
            raw=r.read(); hd={k.lower():v for k,v in r.headers.items()}
            try: return r.status,json.loads(raw),hd
            except Exception: return r.status,raw,hd
    except urllib.error.HTTPError as e:
        raw=e.read(); hd={k.lower():v for k,v in e.headers.items()}
        try: return e.code,json.loads(raw),hd
        except Exception: return e.code,raw,hd
def main():
    vip="79066864078"; vip2="+7 906 686 40 78"
    # 1) VIP request_code IP limitini chetlab o'tadi (bot tokenisiz 503, lekin 429 emas)
    sts=[http("POST","/api/auth/request_code",{"phone":vip})[0] for _ in range(20)]
    check("VIP request_code 20 marta -> 429 yo'q", all(s==503 for s in sts), sts)
    # 2) VIP verify: eskirgan kod, attempts=5, 10 marta xato -> bloklanmaydi
    con=sqlite3.connect(DB,timeout=5); t=int(time.time())
    con.execute("INSERT OR REPLACE INTO auth_codes(phone,code,expires_at,sent,attempts,created_at) VALUES (?,?,?,?,?,?)",(vip,"123456",t-100,0,5,t-400)); con.commit(); con.close()
    wrong=[http("POST","/api/auth/verify",{"phone":vip,"code":"000000"}) for _ in range(10)]
    check("VIP 10 marta xato -> 400, 429/attempts blok yo'q", all(s==400 and "Juda ko" not in d.get("detail","") for s,d,_ in wrong), [(s,d) for s,d,_ in wrong[:2]])
    con=sqlite3.connect(DB,timeout=5); at=con.execute("SELECT attempts FROM auth_codes WHERE phone=?",(vip,)).fetchone(); con.close()
    check("VIP xato urinishlari attempts ni oshirmaydi", at and at[0]==5, at)
    # 3) Muddati o'tgan bo'lsa ham to'g'ri kod bilan kiradi (turli format)
    st,d,_=http("POST","/api/auth/verify",{"phone":vip2,"code":"123456"})
    check("VIP eskirgan kod bilan ham kirdi (200)", st==200 and d.get("token") and d["user"].get("phone")==vip, (st,d))
    tok=d.get("token","")
    st,me,_=http("GET","/api/me",token=tok)
    check("VIP token /api/me ishlaydi, phone bilan", st==200 and me["user"].get("phone")==vip, (st,me))
    # 4) VIP token bilan API bucket limiti (contacts/add 60/600) chetlab o'tiladi
    sts=[http("POST","/api/contacts/add",{"phone":vip},token=tok)[0] for _ in range(75)]
    check("VIP token 75 ta contacts/add -> 429 yo'q", 429 not in sts and all(s==400 for s in sts), sorted(set(sts)))
    # 5) Oddiy raqam limiti saqlanib qolgan (request_code 9-si 429, boshqa IP)
    h={"CF-Connecting-IP":"198.18.9.77"}
    sts=[http("POST","/api/auth/request_code",{"phone":"998900000123"},headers=h)[0] for _ in range(9)]
    check("oddiy raqam: 8x503, 9-si 429", sts[:8]==[503]*8 and sts[8]==429, sts)
    print(f"\nNATIJA: {passed} ta o'tdi, {failed} ta yiqildi")
    return failed
if __name__=="__main__":
    try: sys.exit(0 if main()==0 else 1)
    except Exception as e:
        import traceback; traceback.print_exc(); print("NATIJA: 0 ta o'tdi, 1 ta yiqildi"); sys.exit(1)
