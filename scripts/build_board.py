#!/usr/bin/env python3
"""게시판 화면 만들기: board/posts.json → board/index.html, board/<slug>/index.html, sitemap.xml 게시판 구간.

새 글은 board/posts.json 의 posts 맨 앞에 넣고 이 스크립트를 실행한다(GitHub 자동 작업 board.yml 이 대신 실행).
화면은 이 사이트 보안 정책(인라인 스크립트 금지)을 지키며, 글자 크기 조절은 board/board.js 가 맡는다.
"""
import json, os, re, html, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://gbstatistics.kr"
SITE_NAME = "박종혁의 지역산업·공간정보 스마트 분석"
BOARD_DIR = os.path.join(ROOT, "board")
VER = "20261228b"

e = lambda s: html.escape(str(s), quote=True)


def load():
    with open(os.path.join(BOARD_DIR, "posts.json"), encoding="utf-8") as f:
        data = json.load(f)
    posts = data["posts"]
    for p in posts:
        if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", p["slug"]):
            raise SystemExit(f"slug 형식 오류: {p['slug']}")
    posts.sort(key=lambda p: p["date"], reverse=True)
    return posts


def iso_secs(d):
    m = re.fullmatch(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", d)
    if not m:
        raise SystemExit(f"duration 형식 오류(예: PT57S, PT3M20S): {d}")
    h, mi, s = (int(x or 0) for x in m.groups())
    return h * 3600 + mi * 60 + s


def kdate(d):
    y, m, dd = d.split("-")
    return f"{int(y)}년 {int(m)}월 {int(dd)}일"


CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
       "font-src https://fonts.gstatic.com data:; img-src 'self' data:; media-src 'self'; connect-src 'self'; "
       "base-uri 'self'; form-action 'none'; object-src 'none'")


def head(title, desc, canonical, depth, og_image, extra="", jsonld=None):
    up = "../" * depth
    ld = ""
    if jsonld:
        ld = '<script type="application/ld+json">' + json.dumps(jsonld, ensure_ascii=False) + "</script>\n"
    return f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="{CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<meta name="robots" content="index,follow,max-image-preview:large,max-video-preview:-1">
<link rel="canonical" href="{e(canonical)}">
<meta property="og:type" content="{'video.other' if 'og:video' in extra else 'website'}">
<meta property="og:site_name" content="{e(SITE_NAME)}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{e(canonical)}">
<meta property="og:image" content="{e(og_image)}">
<meta property="og:locale" content="ko_KR">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{e(title)}">
<meta name="twitter:description" content="{e(desc)}">
<meta name="twitter:image" content="{e(og_image)}">
{extra}<meta name="theme-color" content="#0B1626">
<link rel="icon" href="{up}icons/favicon-32.png" sizes="32x32" type="image/png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="{up}board/board.css?v={VER}">
<script src="{up}assets/gb-core.js?v=20261207h1"></script>
<script src="{up}board/board.js?v={VER}" defer></script>
{ld}</head>
<body>
<header class="bd-top">
  <div class="bd-wrap bd-top-in">
    <a class="bd-brand" href="{up}"><b>박종혁의</b><span>지역산업·공간정보 스마트 분석</span></a>
    <nav class="bd-nav" aria-label="게시판 메뉴">
      <a href="{up}">홈</a>
      <a href="{up}board/" aria-current="{ 'page' if depth == 1 else 'false' }">게시판</a>
    </nav>
    <div class="bd-fs" role="group" aria-label="글자 크기">
      <button type="button" data-fs="-1" aria-label="글자 작게">가-</button>
      <button type="button" data-fs="0" aria-label="기본 글자 크기">가</button>
      <button type="button" data-fs="1" aria-label="글자 크게">가+</button>
    </div>
  </div>
</header>
"""


FOOT = """<footer class="bd-foot">
  <div class="bd-wrap wrap">
    <p>운영 박종혁(비영리) · 게시판의 글과 영상은 관리자 개인의 활동 소개이며 관련 기관의 공식 입장이 아닙니다.</p>
  </div>
</footer>
</body>
</html>
"""


def video_tag(v, title):
    return (f'<figure class="bd-video"><video controls playsinline preload="metadata" poster="{e(v["poster"])}" '
            f'aria-label="{e(title)} 소개 영상"><source src="{e(v["src"])}" type="video/mp4">'
            f'이 브라우저에서는 영상을 재생할 수 없습니다. <a href="{e(v["src"])}">영상 파일 열기</a></video></figure>')


def render_body(blocks):
    out = []
    for b in blocks:
        if "h" in b:
            out.append(f"<h2>{e(b['h'])}</h2>")
        elif "p" in b:
            out.append(f"<p>{e(b['p'])}</p>")
        elif "quote" in b:
            out.append(f'<blockquote class="bd-quote">{e(b["quote"])}</blockquote>')
        elif "en" in b:
            out.append(f'<section class="bd-en" lang="en"><h2>In English</h2><p>{e(b["en"])}</p></section>')
        elif "link" in b:
            out.append(f'<p class="bd-link"><a href="{e(b["link"]["href"])}" target="_blank" rel="noopener">{e(b["link"]["text"])}</a></p>')
        elif "note" in b:
            out.append(f'<p class="bd-note">{e(b["note"])}</p>')
    return "\n".join(out)


def post_page(p, posts):
    url = f"{SITE}/board/{p['slug']}/"
    v = p.get("video")
    og_image = SITE + (v["poster"] if v else "/og-image.png?v=2")
    desc = p["summary"]
    graph = [{
        "@type": "BlogPosting", "@id": url + "#post", "headline": p["title"],
        "alternativeHeadline": p.get("subtitle", ""), "description": desc,
        "datePublished": p["date"], "dateModified": p.get("updated", p["date"]),
        "inLanguage": "ko", "keywords": ", ".join(p.get("keywords", [])),
        "mainEntityOfPage": url, "image": og_image,
        "author": {"@type": "Person", "name": "박종혁"},
        "publisher": {"@type": "Organization", "name": SITE_NAME, "url": SITE + "/"},
        "isPartOf": {"@id": SITE + "/#website"},
    }]
    extra = ""
    if v:
        vo = {"@type": "VideoObject", "@id": url + "#video", "name": v["name"], "description": v["description"],
              "thumbnailUrl": [SITE + v["poster"]], "uploadDate": v["uploadDate"], "duration": v["duration"],
              "contentUrl": SITE + v["src"], "inLanguage": "ko"}
        if p.get("youtube"):
            vo["sameAs"] = p["youtube"]
        graph.append(vo)
        graph[0]["video"] = {"@id": url + "#video"}
        extra = (f'<meta property="og:video" content="{e(SITE + v["src"])}">\n'
                 f'<meta property="og:video:type" content="video/mp4">\n')
    graph.append({"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "홈", "item": SITE + "/"},
        {"@type": "ListItem", "position": 2, "name": "게시판", "item": SITE + "/board/"},
        {"@type": "ListItem", "position": 3, "name": p["title"], "item": url}]})
    ld = {"@context": "https://schema.org", "@graph": graph}
    title = f"{p['title']} · 게시판 · {SITE_NAME}"
    h = head(title, desc, url, 2, og_image, extra, ld)
    yt = ""
    if p.get("youtube"):
        yt = f'<p class="bd-link"><a href="{e(p["youtube"])}" target="_blank" rel="noopener">유튜브에서 보기</a></p>'
    idx = [x["slug"] for x in posts].index(p["slug"])
    nav = []
    if idx + 1 < len(posts):
        o = posts[idx + 1]; nav.append(f'<a class="bd-prev" href="../{e(o["slug"])}/"><small>이전 글</small>{e(o["title"])}</a>')
    if idx > 0:
        o = posts[idx - 1]; nav.append(f'<a class="bd-next" href="../{e(o["slug"])}/"><small>다음 글</small>{e(o["title"])}</a>')
    body = f"""<main class="bd-wrap bd-post">
  <p class="bd-crumb"><a href="../../">홈</a> › <a href="../">게시판</a></p>
  <article>
    <header class="bd-post-head">
      <p class="bd-meta"><span class="bd-cat">{e(p.get('category', '소식'))}</span><time datetime="{e(p['date'])}">{kdate(p['date'])}</time></p>
      <h1>{e(p['title'])}</h1>
      {f'<p class="bd-sub">{e(p["subtitle"])}</p>' if p.get('subtitle') else ''}
    </header>
    {video_tag(v, p['title']) if v else ''}
    {yt}
    <div class="bd-body">
{render_body(p.get('body', []))}
    </div>
  </article>
  <nav class="bd-pn" aria-label="다른 글">{''.join(nav)}<a class="bd-list" href="../">목록 보기</a></nav>
</main>
"""
    return h + body + FOOT


def index_page(posts):
    url = SITE + "/board/"
    desc = "새 소식과 작업 소개를 올리는 게시판입니다."
    ld = {"@context": "https://schema.org", "@graph": [
        {"@type": "CollectionPage", "@id": url, "name": "게시판", "description": desc, "url": url,
         "isPartOf": {"@id": SITE + "/#website"}, "inLanguage": "ko"},
        {"@type": "ItemList", "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "url": f"{url}{p['slug']}/", "name": p["title"]}
            for i, p in enumerate(posts)]}]}
    h = head(f"게시판 · {SITE_NAME}", desc, url, 1, SITE + "/og-image.png?v=2", "", ld)
    cards = []
    for p in posts:
        v = p.get("video")
        thumb = (f'<span class="bd-thumb"><img src="..{e(v["poster"])}" alt="" loading="lazy" width="640" height="360">'
                 f'<i class="bd-play" aria-hidden="true"></i></span>') if v else ""
        cards.append(f"""<li><a class="bd-card" href="{e(p['slug'])}/">{thumb}<span class="bd-card-txt">
<span class="bd-meta"><span class="bd-cat">{e(p.get('category', '소식'))}</span><time datetime="{e(p['date'])}">{kdate(p['date'])}</time></span>
<strong>{e(p['title'])}</strong>
{f'<em>{e(p["subtitle"])}</em>' if p.get('subtitle') else ''}
<span class="bd-sum">{e(p['summary'])}</span></span></a></li>""")
    body = f"""<main class="bd-wrap">
  <section class="bd-hero">
    <p class="bd-eyebrow">BOARD</p>
    <h1>게시판</h1>
    <p>새 소식과 작업 소개를 올리는 곳입니다. 글은 최신순으로 보입니다.</p>
  </section>
  <ul class="bd-cards">
{chr(10).join(cards)}
  </ul>
</main>
"""
    return h + body + FOOT


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    old = open(path, encoding="utf-8").read() if os.path.exists(path) else None
    if old != text:
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        print("갱신:", os.path.relpath(path, ROOT))


def update_sitemap(posts):
    sm_path = os.path.join(ROOT, "sitemap.xml")
    sm = open(sm_path, encoding="utf-8").read()
    if "xmlns:video=" not in sm:
        sm = sm.replace('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
                        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
                        'xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"', 1)
    sm = re.sub(r"\s*<!-- board:start -->.*?<!-- board:end -->", "", sm, flags=re.S)
    newest = posts[0]["date"] if posts else datetime.date.today().isoformat()
    parts = ["  <!-- board:start -->",
             f"  <url>\n    <loc>{SITE}/board/</loc>\n    <lastmod>{newest}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>"]
    for p in posts:
        u = f"  <url>\n    <loc>{SITE}/board/{p['slug']}/</loc>\n    <lastmod>{p.get('updated', p['date'])}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>"
        v = p.get("video")
        if v:
            u += (f"\n    <video:video>\n      <video:thumbnail_loc>{SITE}{e(v['poster'])}</video:thumbnail_loc>"
                  f"\n      <video:title>{e(v['name'])}</video:title>"
                  f"\n      <video:description>{e(v['description'])}</video:description>"
                  f"\n      <video:content_loc>{SITE}{e(v['src'])}</video:content_loc>"
                  f"\n      <video:duration>{iso_secs(v['duration'])}</video:duration>"
                  f"\n      <video:publication_date>{e(v['uploadDate'])}</video:publication_date>"
                  f"\n      <video:family_friendly>yes</video:family_friendly>\n    </video:video>")
        parts.append(u + "\n  </url>")
    parts.append("  <!-- board:end -->")
    sm = sm.replace("</urlset>", "\n".join(parts) + "\n</urlset>", 1)
    write(sm_path, sm)


def main():
    posts = load()
    write(os.path.join(BOARD_DIR, "index.html"), index_page(posts))
    for p in posts:
        write(os.path.join(BOARD_DIR, p["slug"], "index.html"), post_page(p, posts))
    update_sitemap(posts)
    with open(os.path.join(BOARD_DIR, "urls.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join([SITE + "/board/"] + [f"{SITE}/board/{p['slug']}/" for p in posts]) + "\n")


if __name__ == "__main__":
    main()
