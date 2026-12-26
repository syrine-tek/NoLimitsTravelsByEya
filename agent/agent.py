import argparse, csv, json, re, time, sys
from datetime import datetime, date, timezone
from pathlib import Path
from urllib.parse import urljoin, urlsplit, parse_qs, urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError
from urllib.robotparser import RobotFileParser
from xml.etree import ElementTree
from lxml import html

BASE="https://www.nolimitstravels.tn"
UA="NLT-Catalogue-Collector/2.0"
HOST=urlsplit(BASE).hostname
HOTEL=re.compile(r"^/fr/hotel/[^/]+-(\d+)/?$")
class Stop(Exception): pass
class SafeRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if urlsplit(newurl).hostname != urlsplit(req.full_url).hostname or urlsplit(newurl).scheme!="https":
            raise Stop("Redirection hors du domaine autorisé")
        return super().redirect_request(req, fp, code, msg, headers, newurl)
opener=build_opener(SafeRedirect())
def clean(t): return " ".join(str(t or "").split())
def tx(n): return clean(" ".join(n.itertext())) if n is not None else ""
def first(n,x): return next(iter(n.xpath(x)),None)
def canonical(url):
    u=urlsplit(urljoin(BASE,url))
    return BASE+u.path.rstrip("/") if u.scheme=="https" and u.hostname==HOST and HOTEL.fullmatch(u.path) else None
def hotel_id(url): return HOTEL.fullmatch(urlsplit(url).path).group(1)
def timestamp(): return datetime.now(timezone.utc).isoformat()
class Fetcher:
    def __init__(self,delay):
        self.delay=max(2,delay); self.last=0; self.robots={}
    def raw(self,url,limit=12_000_000):
        time.sleep(max(0,self.delay-(time.monotonic()-self.last)))
        self.last=time.monotonic()
        try:
            with opener.open(Request(url,headers={"User-Agent":UA,"Accept":"*/*"}),timeout=30) as r:
                b=r.read(limit+1)
                if len(b)>limit: raise Stop("Réponse trop volumineuse")
                return b
        except HTTPError as e:
            if e.code in (401,403,429): raise Stop(f"HTTP {e.code}: collecte arrêtée.") from None
            raise
    def get(self,url,limit=12_000_000):
        u=urlsplit(url)
        if u.scheme!="https" or not u.hostname or u.username or u.password: raise Stop("URL non autorisée")
        if u.hostname not in self.robots:
            rp=RobotFileParser(); root=f"https://{u.hostname}/robots.txt"
            try: rp.parse(self.raw(root,250_000).decode("utf-8","replace").splitlines())
            except HTTPError as e:
                if e.code==404: rp.parse(["User-agent: *","Allow: /"])
                else: raise
            self.robots[u.hostname]=rp
        if not self.robots[u.hostname].can_fetch(UA,url): raise Stop("Chemin interdit par robots.txt: "+url)
        return self.raw(url,limit)
def price(text):
    m=re.search(r"(?:TND|DT)\s*([\d\s\u202f\xa0]+(?:[.,]\d+)?)|([\d\s\u202f\xa0]+(?:[.,]\d+)?)\s*(?:TND|DT)",text or "",re.I)
    if not m:return None
    x=re.sub(r"\s","",m.group(1) or m.group(2)).replace(",",".")
    try: return float(x) if float(x)>0 else None
    except ValueError:return None
def image_url(src):
    if not src:return None
    u=urlsplit(urljoin(BASE,src))
    if u.path=="/_next/image":
        return (parse_qs(u.query).get("url") or [None])[0]
    return u.geturl() if u.scheme=="https" else None
def home_cards(doc):
    out=[]
    for a in doc.xpath('//a[contains(@href,"/fr/hotel/")]'):
        url=canonical(a.get("href",""))
        name=tx(first(a,'.//h3'))
        if not url or not name:continue
        text=tx(a); chunks=[clean(x) for x in a.xpath('.//text()') if clean(x)]
        tag=next((x for x in chunks if x in ("Vente flash","Luxe","Offre limitée")),None)
        pricepart=next((x for x in chunks if re.search(r"\b(?:TND|DT)\s*\d",x)),None)
        q=parse_qs(urlsplit(a.get("href")).query)
        out.append({"hotel_id":hotel_id(url),"name":name,"tag":tag,"listed_price_tnd":price(pricepart),"price_basis":"per_night" if "/ nuit" in text else None,
                    "check_in":q.get("checkIn",[None])[0],"check_out":q.get("checkOut",[None])[0],"adults":q.get("adults",[None])[0],"children":q.get("children",[None])[0],"rooms":q.get("rooms",[None])[0],
                    "discount_percent":None,"booking_valid_until":None,"availability":"not_verified","source_url":urljoin(BASE,a.get("href")),"observed_at":timestamp()})
    return out
def parse_sitemap(data):
    return list(dict.fromkeys(u for e in ElementTree.fromstring(data).iter() if e.tag.rsplit("}",1)[-1]=="loc" and e.text and (u:=canonical(e.text.strip()))))
def hotel(doc,url,include_description=False):
    meta={}
    for el in doc.xpath('//script[@type="application/ld+json"]'):
        try:
            item=json.loads(el.text or "")
            if isinstance(item,dict) and item.get("@type")=="Hotel":meta=item;break
        except ValueError:pass
    name=meta.get("name") or tx(first(doc,"//h1"))
    if not name or not meta:raise ValueError("Fiche hôtel non reconnue")
    address=meta.get("address") or {}
    photos=[]
    for img in doc.xpath("//img"):
        alt=img.get("alt","")
        if alt.startswith(name+" - Image") or alt.startswith(name+" thumbnail") or alt==name:
            src=image_url(img.get("src") or img.get("data-src"))
            if src and src.startswith("https://") and src not in photos:photos.append(src)
    primary=meta.get("image")
    if isinstance(primary,str) and primary.startswith("https://") and primary not in photos:photos.insert(0,primary)
    main=first(doc,"//h1")
    summary=tx(main.getparent()) if main is not None else ""
    amount=price(tx(first(main.getparent(),'.//p//span[contains(@class,"font-bold") and contains(@class,"text-primary")]'))) if main is not None else None
    amenities=first(doc,'//h3[normalize-space(.)="Équipements"]')
    room_head=first(doc,'//h2[normalize-space(.)="Chambres"]')
    desc=first(doc,'//*[contains(concat(" ",normalize-space(@class)," ")," hotel-description ")]')
    row={"hotel_id":hotel_id(url),"name":name,"city":address.get("addressLocality"),"country":address.get("addressCountry"),"address":clean(address.get("streetAddress")),
         "stars":(meta.get("starRating") or {}).get("ratingValue"),"listed_from_tnd":amount,"price_basis":"unspecified_on_detail","availability":"not_verified",
         "amenities":[tx(x) for x in amenities.getparent().xpath('.//span[contains(@class,"capitalize")]') if tx(x)] if amenities is not None else [],
         "rooms":[tx(x) for x in room_head.getparent().xpath('.//li//h3') if tx(x)] if room_head is not None else [],
         "photo_urls":photos,"source_url":canonical(url),"observed_at":timestamp()}
    if include_description:row["description"]=tx(desc) or meta.get("description")
    return row
def dated_result(doc,url,query):
    h=first(doc,'//h2[normalize-space(.)="Chambres disponibles"]')
    section=tx(h.getparent()) if h is not None else ""
    status="not_verified"
    if "Tarifs non disponibles" in section:status="rates_not_displayed_for_dates"
    elif h is not None and section:status="visible_section_requires_review"
    return {"hotel_id":hotel_id(url),**query,"status":status,"visible_room_section":section[:8000],"source_url":url,"observed_at":timestamp()}
def download_photos(fetcher,out,h,allowed_hosts):
    files=[]
    for i,url in enumerate(h["photo_urls"],1):
        if urlsplit(url).hostname not in allowed_hosts:continue
        raw=fetcher.get(url,10_000_000)
        ext="jpg" if raw.startswith(b"\xff\xd8\xff") else "png" if raw.startswith(b"\x89PNG\r\n\x1a\n") else "webp" if raw[:4]==b"RIFF" and raw[8:12]==b"WEBP" else None
        if not ext:continue
        target=out/"images"/h["hotel_id"]/(str(i)+"."+ext)
        target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(raw)
        files.append(str(target.relative_to(out)))
    return files

def write_csv(path,rows):
    with path.open("w",encoding="utf-8-sig",newline="") as f:
        if not rows:return
        fields=list(dict.fromkeys(k for r in rows for k in r))
        w=csv.DictWriter(f,fieldnames=fields);w.writeheader()
        for r in rows:w.writerow({k:json.dumps(v,ensure_ascii=False) if isinstance(v,(dict,list)) else v for k,v in r.items()})
def save(out,hotels,offers,rates,urls,errors):
    data={"source":BASE+"/fr","generated_at":timestamp(),"discovered_count":len(urls),"hotels":hotels,"offers":offers,"dated_checks":rates,"errors":errors}
    (out/"hotels.json").write_text(json.dumps(data,indent=2,ensure_ascii=False),encoding="utf-8")
    write_csv(out/"hotels.csv",hotels);write_csv(out/"offers.csv",offers);write_csv(out/"dated_checks.csv",rates)
    write_csv(out/"photos.csv",[{"hotel_id":h["hotel_id"],"name":h["name"],"photo_url":u,"source_url":h["source_url"]} for h in hotels for u in h["photo_urls"]])
    (out/"hotel_urls.json").write_text(json.dumps(urls,indent=2),encoding="utf-8")
def main():
    p=argparse.ArgumentParser(description="Scraping des pages publiques No Limits Travels")
    p.add_argument("--limit",type=int,default=5);p.add_argument("--all",action="store_true")
    p.add_argument("--delay",type=float,default=2);p.add_argument("--out",default="output")
    p.add_argument("--check-in");p.add_argument("--check-out");p.add_argument("--adults",type=int,default=2);p.add_argument("--rooms",type=int,default=1)
    p.add_argument("--include-description",action="store_true",help="Seulement si réutilisation autorisée")
    p.add_argument("--authorized-image-host",action="append",default=[],help="Hôte image exact dont le téléchargement est autorisé; répétable")
    a=p.parse_args()
    if a.limit<1 or a.adults<1 or a.rooms<1:p.error("Valeurs positives requises")
    if bool(a.check_in)!=bool(a.check_out):p.error("Indiquer les deux dates")
    query=None
    if a.check_in:
        if date.fromisoformat(a.check_out)<=date.fromisoformat(a.check_in):p.error("Dates invalides")
        query={"checkIn":a.check_in,"checkOut":a.check_out,"adults":a.adults,"children":0,"rooms":a.rooms}
    f=Fetcher(a.delay);out=Path(a.out);out.mkdir(parents=True,exist_ok=True)
    offers=home_cards(html.fromstring(f.get(BASE+"/fr")));urls=parse_sitemap(f.get(BASE+"/sitemap.xml"))
    urls=list(dict.fromkeys([canonical(x["source_url"]) for x in offers]+urls))
    print(f"{len(urls)} liens hôtels découverts, {len(offers)} offres/cartes publiques",flush=True)
    hotels=[];rates=[];errors=[]
    try:
        for url in urls if a.all else urls[:a.limit]:
            try:
                h=hotel(html.fromstring(f.get(url)),url,a.include_description);hotels.append(h)
                if a.authorized_image_host:h["downloaded_images"]=download_photos(f,out,h,set(a.authorized_image_host))
                print(f'{len(hotels)} | {h["name"]} | {len(h["photo_urls"])} photos',flush=True)
                if query:
                    u=url+"?"+urlencode(query);rates.append(dated_result(html.fromstring(f.get(u)),u,query))
            except Stop:raise
            except (ValueError,OSError) as e:errors.append({"url":url,"error":str(e)});print("Erreur:",url,e,flush=True)
            save(out,hotels,offers,rates,urls,errors)
    finally:save(out,hotels,offers,rates,urls,errors)
if __name__=="__main__":
    try:main()
    except (Stop,ValueError,OSError) as e:print("Arrêt:",e,file=sys.stderr);sys.exit(1)
