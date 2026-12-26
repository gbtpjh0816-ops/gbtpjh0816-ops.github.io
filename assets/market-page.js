
(function(){
"use strict";
var $=function(i){return document.getElementById(i)};
var SIDO={"11":"서울","21":"부산","22":"대구","23":"인천","24":"광주","25":"대전","26":"울산","29":"세종","31":"경기","32":"강원","33":"충북","34":"충남","35":"전북","36":"전남","37":"경북","38":"경남","39":"제주"};
var SHORT={"10":"식료품","11":"음료","13":"섬유","14":"의복","15":"가죽·신발","16":"목재","17":"종이","18":"인쇄","19":"석유정제","20":"화학","21":"의약품","22":"고무·플라스틱","23":"비금속광물","24":"1차 금속","25":"금속가공","26":"전자부품·통신장비","27":"의료·정밀기기","28":"전기장비","29":"기계","30":"자동차","31":"기타 운송장비","32":"가구","33":"기타 제품","35":"전기·가스","41":"종합건설","42":"전문건설","45":"자동차 판매","46":"도매","47":"소매","49":"육상운송","50":"수상운송","51":"항공운송","52":"창고·운송서비스","55":"숙박","56":"음식점","58":"출판·소프트웨어","59":"영상·방송제작","60":"방송","61":"통신","62":"IT서비스","63":"정보서비스","64":"금융","65":"보험","66":"금융서비스","68":"부동산","70":"연구개발","71":"전문서비스","72":"엔지니어링","73":"기타 과학기술","74":"사업시설관리","75":"사업지원","85":"교육","86":"보건","90":"창작·예술","91":"스포츠·오락","96":"기타 개인서비스"};
var RA=[],KPQ=null,S,D,LT,R=[],tab="cap",mkt="all",shown=50,mapM="0",mapN=120,sortK=null,sortD=-1;

function fmt(v,d){if(v===null||v===undefined||!isFinite(v))return"-";var s=Math.abs(v).toFixed(d||0).split(".");s[0]=s[0].replace(/\B(?=(\d{3})+(?!\d))/g,",");return(v<0&&Number(Math.abs(v).toFixed(d||0))!==0?"-":"")+s.join(".");}
function jong(w){var c=String(w).replace(/[^가-힣0-9A-Za-z]/g,"").slice(-1);if(/[가-힣]/.test(c))return(c.charCodeAt(0)-44032)%28>0;if(/[0-9]/.test(c))return"013678".indexOf(c)>=0;return/[LMNR]/i.test(c);}
function ig(w){return w+(jong(w)?"이":"가");}function ro(w){var c=String(w).slice(-1);return w+(jong(w)&&!(/[가-힣]/.test(c)&&(c.charCodeAt(0)-44032)%28===8)&&"178".indexOf(c)<0?"으로":"로");}
function sg(v,d){return(v>0?"+":"")+fmt(v,d);}
function cls(v){return v>0?"up":v<0?"dn":"";}
function arrow(v){return v>0?"▲ ":v<0?"▼ ":"";}
function eok(v){if(v===null||!isFinite(v))return"-";if(Math.abs(v)>=10000)return fmt(v/10000,1)+"조";return fmt(v)+"억";}
function dt(s){return s.slice(0,4)+"."+s.slice(4,6)+"."+s.slice(6,8);}
function J(u){return window.GB&&GB.json?GB.json(u):fetch(u).then(function(r){if(!r.ok)throw new Error(u);return r.json();});}

Promise.all([J("data/market/stocks.json"),J("data/market/daily.json"),J("data/market/latest.json"),J("data/market/fin.json").catch(function(){return null;})]).then(function(a){
  FIN=a[3];
  S=a[0];D=a[1].s;LT=a[2].s;
  var c=function(n){return S.cols.indexOf(n);};
  var K={code:c("종목코드"),name:c("종목명"),m:c("시장(0 유가증권·1 코스닥)"),close:c("종가(원)"),diff:c("전일 대비(원)"),rate:c("등락률(%)"),vol:c("거래량(주)"),amt:c("거래대금(백만 원)"),cap:c("시가총액(억 원)"),hi:c("최근 1년 종가 최고(원)"),lo:c("최근 1년 종가 최저(원)"),r1m:c("1개월 수익률(%)"),r3m:c("3개월 수익률(%)"),r6m:c("6개월 수익률(%)"),r1y:c("1년 수익률(%)"),ytd:c("올해 수익률(%, 지난해 마지막 거래일 종가 대비)"),sido:c("본사 시도 코드"),sgg:c("본사 시군구"),ind:c("업종 코드(한국표준산업분류)")};
  R=S.rows.map(function(r){var o={code:r[K.code],name:r[K.name],m:String(r[K.m]),close:+r[K.close],diff:+r[K.diff],rate:+r[K.rate],vol:+r[K.vol],amt:+r[K.amt]/100,cap:+r[K.cap],hi:+r[K.hi],lo:+r[K.lo],r1m:r[K.r1m],r3m:r[K.r3m],r6m:r[K.r6m],raw:r,r1y:r[K.r1y],ytd:r[K.ytd],sido:String(r[K.sido]||""),sgg:r[K.sgg]||"",ind:String(r[K.ind]||"")};
    o.ind2=o.ind.slice(0,2);o.prevCap=o.cap/(1+o.rate/100);o.hiPos=o.hi>0?o.close/o.hi*100:null;o.loPos=o.lo>0?o.close/o.lo*100:null;return o;});
  hallAsof(dt(S.meta.date)+" 종가 기준 · 상장 "+fmt(R.length)+"개 종목 · 하루 한 번 갱신(실시간 아님)");
  RA=R;R=RA.filter(RegionFilter.test);RegionFilter.mount("rf",RA,onRegion);
  indexCards();summary();sectors();heat();region();buildTabs();table();treemap();tools();rfLab();
}).catch(function(e){hallFail(e);});

function breadth(m){var u=0,d=0,f=0,lu=0,ld=0;R.forEach(function(o){if(m!==null&&o.m!==m)return;if(o.rate>0)u++;else if(o.rate<0)d++;else f++;if(o.rate>=29.5)lu++;if(o.rate<=-29.5)ld++;});return{u:u,d:d,f:f,lu:lu,ld:ld,n:u+d+f};}
function spark(key){var s=D[key],t=s.t.slice(-120),v=s.v.slice(-120),W=300,H=56,lo=Infinity,hi=-Infinity;v.forEach(function(x){if(x!==null){lo=Math.min(lo,x);hi=Math.max(hi,x);}});
  var p="";v.forEach(function(x,i){if(x===null)return;p+=(p?"L":"M")+(i/(v.length-1)*W).toFixed(1)+" "+(4+(hi-x)/(hi-lo||1)*(H-8)).toFixed(1);});
  var up=v[v.length-1]>=v[0];return'<svg viewBox="0 0 300 56" preserveAspectRatio="none"><path d="'+p+'" fill="none" stroke="'+(up?"#d1312a":"#1e5fb4")+'" stroke-width="1.6"/></svg>';}
function indexCards(){
  var h="";[["kospi","코스피","0","kospi_val","kospi_frn"],["kosdaq","코스닥","1","kosdaq_val","kosdaq_frn"]].forEach(function(x){
    var s=LT[x[0]],ch=s.v-s.pv,pc=ch/s.pv*100,b=breadth(x[2]),val=LT[x[3]],fr=LT[x[4]],y1=(s.v/s.y1-1)*100;
    h+='<div class="card ix"><div class="nm">'+x[1]+' · '+dt(s.t)+'</div><div class="v '+cls(ch)+'">'+fmt(s.v,2)+'</div><div class="c '+cls(ch)+'">'+arrow(ch)+fmt(Math.abs(ch),2)+" ("+sg(pc,2)+"%)</div>"+spark(x[0])+
    '<div class="sub"><span>최근 6개월 흐름</span><span>1년 전 대비 <b class="'+cls(y1)+'">'+sg(y1,1)+'%</b></span></div>'+
    '<div class="breadth"><i style="width:'+(b.u/b.n*100)+'%;background:#d1312a"></i><i style="width:'+(b.f/b.n*100)+'%;background:#b5bac2"></i><i style="width:'+(b.d/b.n*100)+'%;background:#1e5fb4"></i></div>'+
    '<div class="bl"><span class="up">상승 '+fmt(b.u)+(b.lu?" (상한가 "+b.lu+")":"")+'</span><span>보합 '+b.f+'</span><span class="dn">하락 '+fmt(b.d)+(b.ld?" (하한가 "+b.ld+")":"")+'</span></div>'+
    '<div class="sub"><span>거래대금 '+eok(val.v)+' 원</span><span>외국인 순매수 <b class="'+cls(fr?fr.v:0)+'">'+(fr&&fr.t===s.t?sg(fr.v)+"억":"-")+'</b></span></div></div>';});
  var u=LT.usd,k=LT.ktb3;
  h+='<div class="card ix"><div class="nm">함께 보는 지표</div>'+[["usd","원/달러 환율",1,"원"],["ktb3","국고채 3년",3,"%"],["ktb10","국고채 10년",3,"%"],["base","기준금리",2,"%"]].map(function(z){var s=LT[z[0]];if(!s)return"";var ch=s.v-s.pv;return'<div class="sub" style="border:0;padding-top:4px"><span>'+z[1]+'</span><span><b>'+fmt(s.v,z[2])+z[3]+'</b> <span class="'+cls(ch)+'">'+(ch?sg(ch,z[2]):"0")+'</span> <small>'+dt(s.t).slice(5)+'</small></span></div>';}).join("")+
    '<div class="sub"><a href="index.html#econ/market">지수·환율·금리 긴 기간 그래프 →</a></div></div>';
  $("idx").innerHTML=h;
}
function capW(list){var a=0,b=0;list.forEach(function(o){a+=o.cap;b+=o.prevCap;});return b?(a/b-1)*100:0;}
function SC(){return RegionFilter.level()==="all"?"":RegionFilter.label()+" 본사 ";}
function rfLab(){var t=RegionFilter.level()==="all"?"":"지역 범위: "+RegionFilter.label(true);Array.prototype.forEach.call(document.querySelectorAll(".rf-lab"),function(e){e.textContent=t;e.style.display=t?"":"none";});}
function onRegion(){R=RA.filter(RegionFilter.test);shown=50;prep();prepFin();summary();sectors();heat();region();table();treemap();slInit();rlTable();if(PR&&KPQ)pSummary(KPQ[0],KPQ[1]);rfLab();}
function summary(){
  var L=[],ks=LT.kospi,kq=LT.kosdaq,pk=(ks.v/ks.pv-1)*100,pq=(kq.v/kq.pv-1)*100;
  L.push("코스피는 "+ro(fmt(ks.v,2))+" 전 거래일보다 "+fmt(Math.abs(pk),2)+"% "+(pk>=0?"올랐고":"내렸고")+", 코스닥은 "+ro(fmt(kq.v,2))+" "+fmt(Math.abs(pq),2)+"% "+(pq>=0?"올랐음.":"내렸음."));
  if(SC()){var rs=R.filter(function(o){return o.rate>0;}).length,rk=R.filter(function(o){return o.m==="0";}).length;L.push(RegionFilter.label(true)+" 본사 상장기업은 "+fmt(R.length)+"개(코스피 "+fmt(rk)+"개·코스닥 "+fmt(R.length-rk)+"개)이며, 시가총액 "+eok(R.reduce(function(a,o){return a+o.cap;},0))+" 원(전 상장기업의 "+fmt(R.reduce(function(a,o){return a+o.cap;},0)/RA.reduce(function(a,o){return a+o.cap;},0)*100,2)+"%)임. 오늘 시가총액 가중 "+sg(capW(R),2)+"%, "+fmt(rs)+"개가 올랐음.");}
  ["0","1"].forEach(function(m){var b=breadth(m);if(!b.n)return;var nm=SC()+(m==="0"?"유가증권시장 종목":"코스닥시장 종목"),p=b.u/b.n*100,idx=m==="0"?pk:pq;
    var t=nm+"에서는 "+fmt(b.n)+"개 종목 중 "+fmt(b.u)+"개("+fmt(p,1)+"%)가 오르고 "+fmt(b.d)+"개가 내렸음";
    if(SC())t+="";else if(idx>0&&p<50)t+=". 지수는 올랐으나 내린 종목이 더 많아, 상승이 일부 종목에 몰린 하루였음";
    else if(idx<0&&p>50)t+=". 지수는 내렸으나 오른 종목이 더 많아, 하락이 일부 대형 종목에 몰린 하루였음";
    L.push(t+".");});
  var ko=R.filter(function(o){return o.m==="0";}).sort(function(a,b){return b.cap-a.cap;}),tot=0,top=0;if(ko.length>=20){
  ko.forEach(function(o,i){var d=o.cap-o.prevCap;tot+=d;if(i<10)top+=d;});
  var up10=ko.slice(0,10).filter(function(o){return o.rate>0;}).length;
  var kcap=ko.reduce(function(s,o){return s+o.cap;},0),t10=ko.slice(0,10).reduce(function(s,o){return s+o.cap;},0);
  L.push(SC()+"유가증권시장 시가총액 상위 10개 종목이 "+(SC()?"그 합계":"시장 시가총액")+"의 "+fmt(t10/kcap*100,1)+"%를 차지하며(시장 집중도), 이 가운데 "+up10+"개가 올랐음.");
  L.push("이들 상위 10개 종목의 시가총액 증감("+sg(top/10000,1)+"조 원)이 "+(SC()?"그 합계":"시장 전체")+" 증감("+sg(tot/10000,1)+"조 원)의 "+(tot!==0?fmt(top/tot*100,0)+"%":"-")+"에 해당함.");}
  var sec=sectorList().filter(function(s){return s.cap>=(SC()?5000:50000)&&s.n>=(SC()?3:5);});
  if(sec.length){sec.sort(function(a,b){return b.chg-a.chg;});var hi=sec[0],lo=sec[sec.length-1];
    L.push(SC()+(SC()?"시가총액 5천억 원 이상 업종 가운데 ":"시가총액 5조 원 이상 업종 가운데 ")+hi.nm+"("+sg(hi.chg,2)+"%)"+(jong(hi.nm)?"이":"가")+" 가장 많이 올랐고 "+lo.nm+"("+sg(lo.chg,2)+"%)"+(jong(lo.nm)?"이":"가")+" 가장 많이 내렸음.");}
  var am=R.slice().sort(function(a,b){return b.amt-a.amt;}).slice(0,3);
  L.push("거래대금은 "+am.map(function(o){return o.name+"("+eok(o.amt)+" 원, "+sg(o.rate,2)+"%)";}).join(", ")+" 순으로 많았음.");
  var nh=R.filter(function(o){return o.hi>0&&o.close>=o.hi;}).length,nl=R.filter(function(o){return o.lo>0&&o.close<=o.lo;}).length;
  L.push("종가가 최근 1년 최고가인 종목은 "+nh+"개, 최저가인 종목은 "+nl+"개임.");
  var gb=R.filter(function(o){return o.sido==="37"||o.sido==="22";});
  if(gb.length&&!SC()){var gu=gb.filter(function(o){return o.rate>0;}).length;L.push("본사가 대구·경북인 상장기업 "+gb.length+"개는 시가총액 가중 "+sg(capW(gb),2)+"%로, 이 가운데 "+gu+"개가 올랐음.");}
  $("sum").innerHTML="<ul>"+L.map(function(t){return"<li>"+t+"</li>";}).join("")+"</ul>";
}/* ───── 공통: 정렬 가능한 표 ───── */
function dartUrl(c){c=String(c);if(/^\d{6}$/.test(c)&&c.charAt(5)!=="0")c=c.slice(0,5)+"0";return"https://dart.fss.or.kr/dsab007/main.do?autoSearch=Y&option=corp&textCrpNm="+c;}
function val(o,c){return typeof c.k==="function"?c.k(o):o[c.k];}
function mkTable(id,cols,rows,st,opt){
  opt=opt||{};var L=rows.slice();
  if(st.k!==null){var c=cols.filter(function(x){return x.id===st.k;})[0];if(c){L.sort(function(a,b){var x=val(a,c),y=val(b,c),nx=x===null||x===undefined||(typeof x==="number"&&!isFinite(x)),ny=y===null||y===undefined||(typeof y==="number"&&!isFinite(y));if(nx&&ny)return 0;if(nx)return 1;if(ny)return -1;return(typeof x==="string"?x.localeCompare(y,"ko"):x-y)*st.d;});}}
  if(opt.after)opt.after(L);
  var show=opt.limit?L.slice(0,opt.limit):L,h="<tr>";
  cols.forEach(function(c){var sk=c.s!==false;h+="<th"+(sk?' data-c="'+c.id+'"':"")+' class="'+(c.l?"l ":"")+(sk?"sk":"")+(st.k===c.id?" on "+(st.d>0?"asc":"desc"):"")+'">'+c.h+"</th>";});
  h+="</tr>";
  show.forEach(function(o,i){h+="<tr"+(opt.rowAttr?opt.rowAttr(o):"")+">";cols.forEach(function(c){h+='<td class="'+(c.l?"l ":"")+(c.cls?c.cls(o):"")+'">'+(c.f?c.f(o,i):val(o,c))+"</td>";});h+="</tr>";});
  var el=$(id);el.innerHTML="<table>"+h+"</table>";
  Array.prototype.forEach.call(el.querySelectorAll("th[data-c]"),function(th){th.onclick=function(){var k=th.getAttribute("data-c");var c=cols.filter(function(x){return x.id===k;})[0];if(st.k===k)st.d=-st.d;else{st.k=k;st.d=c.asc?1:-1;}if(opt.onSort)opt.onSort();else mkTable(id,cols,rows,st,opt);};});
  return L;
}
function pct(v,d){return v===null||v===undefined||!isFinite(v)?"-":sg(v,d===undefined?2:d)+"%";}
function stamp(){return dt(S.meta.date).replace(/\./g,"");}
var SRC_ROWS=[["출처","금융위원회 「주식시세정보」(공공데이터포털 오픈API 15094808, 원자료 한국거래소)"],["이용허락범위","공공누리 제4유형(출처표시·상업적 이용금지·변경금지), 한국거래소 권리 포함 — 원자료 값은 바꾸지 않았음"],["업종·본사","금융감독원 전자공시시스템(DART) 상장기업 개황(우선주는 보통주의 개황)"],["기준일",""],["작성","박종혁의 지역산업·공간정보 스마트 분석(gbstatistics.kr) — 비영리, 정보 제공용이며 투자 권유가 아님"],["이 사이트 계산","‘사이트 계산’ 시트의 값(비중·회전율·기간 수익률·52주 최고·최저 등)은 원자료로 이 사이트가 계산한 것임. 원자료 시트와 구분함"]];
function srcSheet(extra){var r=[["항목","내용"]].concat(SRC_ROWS.map(function(x){return x[0]==="기준일"?[x[0],dt(S.meta.date)+" 종가"]:x;}));if(extra)r=r.concat(extra);return{name:"출처·이용조건",head:0,widths:[16,110],rows:r};}
function xlBtn(host,fn){var b=document.createElement("button");b.type="button";b.className="xl";b.innerHTML="<b>X</b>엑셀";b.title="엑셀 파일로 내려받기";b.onclick=fn;$(host).appendChild(b);} // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)

/* ───── 업종 ───── */
var PER0=[["rate","1일"],["r1m","1개월"],["r3m","3개월"],["r6m","6개월"],["r1y","1년"],["ytd","올해"]],PR=null;
function pers(){return PR?PER0.concat([["pr","지정 기간"]]):PER0;}
function retW(list,key){var a=0,b=0,n=0;list.forEach(function(o){var r=o[key];if(r===null||r===undefined||!isFinite(r))return;a+=o.cap;b+=o.cap/(1+r/100);n++;});return n&&b?(a/b-1)*100:null;}
function sectorList(m){var g={};R.forEach(function(o){if(m&&o.m!==m)return;var k=o.ind2||"--";(g[k]=g[k]||[]).push(o);});
  return Object.keys(g).filter(function(k){return k!=="--";}).map(function(k){var a=g[k],x={k:k,nm:SHORT[k]||(S.ind[k]||"업종 미상"),n:a.length,cap:a.reduce(function(s,o){return s+o.cap;},0),amt:a.reduce(function(s,o){return s+o.amt;},0),chg:capW(a),u:a.filter(function(o){return o.rate>0;}).length,top:a.slice().sort(function(p,q){return q.cap-p.cap;})[0]};
    pers().forEach(function(p){x["p_"+p[0]]=retW(a,p[0]);});x.up=x.u/x.n*100;return x;});}
var SEC=null,secSt={k:"cap",d:-1},heatSt={k:"cap",d:-1},secM="all";
function mkName(m){return m==="0"?"코스피":m==="1"?"코스닥":"전체";}
function sectors(){SEC=sectorList(secM==="all"?null:secM);var all=R.reduce(function(s,o){return secM==="all"||o.m===secM?s+o.cap:s;},0),mx=0;SEC.forEach(function(x){x.w=x.cap/all*100;mx=Math.max(mx,Math.abs(x.chg));});
  mkTable("sect",[{id:"nm",k:"nm",h:"업종",l:1,asc:1,f:function(o){return'<a class="sn" data-k="'+o.k+'">'+o.nm+"</a>";}},{id:"n",k:"n",h:"종목"},{id:"cap",k:"cap",h:"시가총액",f:function(o){return eok(o.cap);}},{id:"w",k:"w",h:mkName(secM)+" 내 비중",f:function(o){return fmt(o.w,1)+"%";}},
    {id:"chg",k:"chg",h:"등락률",l:1,cls:function(o){return cls(o.chg);},f:function(o){return sg(o.chg,2)+'%<span class="minibar" style="width:'+(Math.abs(o.chg)/(mx||1)*46)+'px;background:'+(o.chg>=0?"#e8a19c":"#9dbbe3")+'"></span>';}},
    {id:"up",k:"up",h:"상승 비율",f:function(o){return fmt(o.up,0)+"%";}},{id:"top",k:function(o){return o.top.name;},h:"대표 종목",l:1,asc:1,f:function(o){return'<a href="stock-lookup.html?code='+o.top.code+'">'+o.top.name+"</a>";}}],SEC,secSt,{onSort:sectors});Array.prototype.forEach.call(document.querySelectorAll("#sect a.sn"),function(a){a.onclick=function(){slInd=a.getAttribute("data-k");slInit();$("secList").scrollIntoView({behavior:"smooth"});};});}
function heatColor(v,lim){if(v===null)return"";return heatCss(v,lim);}
function heatCss(v, lim) { /* 연한 칸은 진한 글씨, 진한 칸은 흰 글씨(글자·배경 명도 대비 4.5:1 이상) */
    if (v === null || v === undefined || !isFinite(v)) return "background:#f6f7f9;color:#5d6778";
    var a = Math.min(1, Math.abs(v) / lim), up = v >= 0;
    if (a < 0.6) return "background:rgba(" + (up ? "208,49,45," : "31,95,191,") + (0.06 + 0.53 * a).toFixed(2) + ");color:#1b2333";
    var t = (a - 0.6) / 0.4, A = up ? [196, 58, 54] : [47, 99, 184], B = up ? [158, 29, 26] : [24, 64, 140];
    return "background:rgb(" + A.map(function (x, i) { return Math.round(x + (B[i] - x) * t); }).join(",") + ");color:#fff";
  }
function heat(){var LIM={rate:3,r1m:10,r3m:20,r6m:30,r1y:50,ytd:50,pr:30};
  var cols=[{id:"nm",k:"nm",h:"업종",l:1,asc:1},{id:"cap",k:"cap",h:"시가총액",f:function(o){return eok(o.cap);}},{id:"w",k:"w",h:mkName(secM)+" 내 비중",f:function(o){return fmt(o.w,1)+"%";}}];
  pers().forEach(function(p){cols.push({id:"p_"+p[0],k:"p_"+p[0],h:p[1],cls:function(){return"hm";},f:function(o){var v=o["p_"+p[0]];return'<span style="display:block;margin:-6px;padding:6px;'+heatColor(v,LIM[p[0]])+'">'+(v===null?"-":sg(v,1)+"%")+"</span>";}});});
  mkTable("heat",cols,SEC.filter(function(x){return x.cap>=(secM==="1"?2000:10000);}),heatSt);}
function secXlsx(){var hd=["업종 코드(중분류)","업종","종목 수","시가총액(억 원)",mkName(secM)+" 내 시가총액 비중(%)","상승 종목 비율(%)"].concat(pers().map(function(p){return p[1]+" 수익률(%)";})).concat(["대표 종목"]);
  var rows=[["업종별 등락·기간 수익률 — "+(SC()?RegionFilter.label(true)+" 본사 상장기업 · ":"")+mkName(secM)+"(시가총액 가중, 이 사이트 계산)"],[dt(S.meta.date)+" 종가 기준"+(SC()?" · 지역 범위 "+RegionFilter.label(true)+" · "+KW53.src:"")],[],hd];
  SEC.slice().sort(function(a,b){return b.cap-a.cap;}).forEach(function(x){rows.push([x.k,x.nm,x.n,Math.round(x.cap),x.w].concat([x.up]).concat(pers().map(function(p){var v=x["p_"+p[0]];return v===null?"":v;})).concat([x.top.name]));});
  XLSX_LITE.download((SC()?RegionFilter.label().replace(/\s+/g,"_")+"_":"")+"업종별_등락_"+mkName(secM)+"_"+stamp()+".xlsx",[{name:"업종별 등락",head:3,freeze:4,widths:[10,22,8,14,10,10,9,9,9,9,9,9,18],rows:rows},srcSheet([["계산 방법","업종 등락률 = 업종 시가총액 합계 ÷ 전일 시가총액 합계 − 1. 기간 수익률은 종목별 기간 수익률을 현재 상장주식수 기준 시가총액으로 가중(주식 수 변화 미반영). 업종은 한국표준산업분류 중분류"]])]);}

/* ───── 본사 지역 ───── */
var REG=null,regSt={k:"cap",d:-1};
function region(){var g={},nm={};R.forEach(function(o){var c=RegionFilter.child(o);if(!c)return;(g[c[0]]=g[c[0]]||[]).push(o);nm[c[0]]=c[1];});var all=R.reduce(function(s,o){return s+o.cap;},0),lv=RegionFilter.level();
  REG=Object.keys(g).map(function(k){var l=g[k],x={k:k,nm:nm[k],n:l.length,k0:l.filter(function(o){return o.m==="0";}).length,cap:l.reduce(function(s,o){return s+o.cap;},0),chg:capW(l),u:l.filter(function(o){return o.rate>0;}).length,top:l.slice().sort(function(p,q){return q.cap-p.cap;}).slice(0,3)};x.w=all?x.cap/all*100:0;
    if(lv==="all"){var K=KW53.by[k];x.kind=K.t;x.mem=K.s.map(function(c){return KW53.sido[c];}).join("·");}pers().forEach(function(p){x["p_"+p[0]]=retW(l,p[0]);});return x;});
  var cn=RegionFilter.childName();$("regionH").firstChild.textContent=(lv==="all"?"5극3특 권역별 상장기업":lv==="kw"?RegionFilter.label()+" 시도별 상장기업":RegionFilter.label()+" 시군구별 상장기업");
  $("regionSub").textContent=lv==="sgg"?"":cn+" 이름을 누르면 그 "+ro(cn)+" 범위가 좁혀집니다";
  var C=[{id:"nm",k:"nm",h:cn,l:1,asc:1,f:function(o){return(lv==="sgg"?o.nm:'<a class="sd" data-sd="'+o.k+'">'+o.nm+"</a>")+(o.kind?' <span class="tag">'+o.kind+"</span>":"");}}];
  if(lv==="all")C.push({id:"mem",k:"mem",h:"구성 시도",l:1,asc:1,f:function(o){return o.mem;}});
  C=C.concat([{id:"n",k:"n",h:"상장기업"},{id:"k0",k:"k0",h:"코스피",},{id:"kq",k:function(o){return o.n-o.k0;},h:"코스닥"},{id:"cap",k:"cap",h:"시가총액",f:function(o){return eok(o.cap);}},{id:"w",k:"w",h:"비중",f:function(o){return fmt(o.w,1)+"%";}},
    {id:"chg",k:"chg",h:"1일",cls:function(o){return cls(o.chg);},f:function(o){return sg(o.chg,2)+"%";}},{id:"p_r1m",k:"p_r1m",h:"1개월",cls:function(o){return cls(o.p_r1m);},f:function(o){return pct(o.p_r1m,1);}},{id:"p_r1y",k:"p_r1y",h:"1년",cls:function(o){return cls(o.p_r1y);},f:function(o){return pct(o.p_r1y,1);}},{id:"p_pr",k:"p_pr",h:"지정 기간",cls:function(o){return cls(o.p_pr);},f:function(o){return PR?pct(o.p_pr,1):'<span style="color:#5d6778">기간 미지정</span>';}},
    {id:"u",k:"u",h:"상승 종목"},{id:"top",s:false,h:"시가총액 상위 기업",l:1,f:function(o){return o.top.map(function(t){return'<a href="stock-lookup.html?code='+t.code+'">'+t.name+"</a>";}).join(", ");}}]);
  mkTable("regionT",C,REG,regSt,{rowAttr:function(o){return o.k==="dg"||o.k==="37"||o.k==="22"?' style="background:#f2f5fa;font-weight:bold"':"";},onSort:function(){region();}});bindSd();}
function bindSd(){Array.prototype.forEach.call(document.querySelectorAll("#regionT a.sd"),function(a){a.onclick=function(){RegionFilter.pick(a.getAttribute("data-sd"));$("region").scrollIntoView({behavior:"smooth"});};});}
/* 업종별 기업 목록(하위 분류별) */
var slInd="26",slLv=3,slM="all",slP="12",slR=null,slSpan=null,slBusy=0;
/* 기간(개월) 수익률: 기간 조회와 같은 기준(시작일 전 거래일 종가 → 끝날 종가) */
var SLP=[["1","1개월"],["2","2개월"],["3","3개월"],["6","6개월"],["9","9개월"],["12","12개월"],["18","18개월"],["24","24개월"],["36","36개월"],["48","48개월"],["60","60개월"],["ytd","올해"],["2020","2020년 이후"],["cus","직접 지정"]];
function slStart(p,last){var y=+last.slice(0,4),m=+last.slice(4,6),d=+last.slice(6,8);if(p==="ytd")return y+"0101";if(p==="2020")return"20200101";var t=new Date(Date.UTC(y,m-1-(+p),d+1));return t.toISOString().slice(0,10).replace(/-/g,"");}
function slLab(){if(slP==="cus")return slSpan?"지정 기간":"직접 지정";return(SLP.filter(function(x){return x[0]===slP;})[0]||["",""])[1];}
function slLoad(){var last=S.meta.date,my=++slBusy,s0=slP==="cus"?"":slStart(slP,last),e0=last;
  $("slCus").style.display=slP==="cus"?"inline-flex":"none";
  if(slP==="cus"){s0=$("slS").value.replace(/-/g,"");e0=$("slE").value.replace(/-/g,"");if(!s0||!e0)return;if(s0>e0){var t=s0;s0=e0;e0=t;}}
  slR=null;slTable();
  Period.returns(s0,e0).then(function(res){if(my!==slBusy)return;slR=res.r;slSpan=res.span;slTable();}).catch(function(e){if(my!==slBusy)return;slR={};slSpan=null;$("slN").textContent+=" · 기간 수익률을 불러오지 못했습니다";});}
function slRet(o){if(!slR)return undefined;var x=slR[o.code];return x&&!x.jump?x.r:null;}
function codeName(c){return S.ind[c]||"";}
function slInit(){var cnt={};R.forEach(function(o){if(o.ind2)cnt[o.ind2]=(cnt[o.ind2]||0)+1;});
  $("slInd").innerHTML=Object.keys(cnt).sort(function(a,b){return cnt[b]-cnt[a];}).map(function(k){return'<option value="'+k+'"'+(k===slInd?" selected":"")+">"+k+" "+(S.ind[k]||SHORT[k]||"")+" ("+cnt[k]+")</option>";}).join("");
  $("slMap").href="map.html?group=sub&ind="+slInd;slTable();}
function slRows(){return R.filter(function(o){return o.ind2===slInd&&(slM==="all"||o.m===slM);});}
function slTable(){var L=slRows(),g={},capT=0;
  L.forEach(function(o){var k=o.ind.length>=slLv?o.ind.slice(0,slLv):o.ind;(g[k]=g[k]||[]).push(o);capT+=o.cap;});
  var keys=Object.keys(g).sort(function(a,b){return g[b].reduce(function(s,o){return s+o.cap;},0)-g[a].reduce(function(s,o){return s+o.cap;},0);});
  $("slN").textContent=slInd+" "+(S.ind[slInd]||"")+" · "+L.length+"개 기업 · 하위 분류 "+keys.length+"개 · 시가총액 "+eok(capT)+" 원"+(slSpan?" · "+slLab()+": "+dt(slSpan.b)+" 종가 → "+dt(slSpan.e)+" 종가":slR===null?" · "+slLab()+" 수익률 계산 중":"");
  var pw=function(a){var x=0,y=0;a.forEach(function(o){var r=slRet(o);if(r===null||r===undefined)return;x+=o.cap;y+=o.cap/(1+r/100);});return y?(x/y-1)*100:null;};
  var pc=function(o){var r=slRet(o);if(r===undefined)return'<span style="color:#5d6778">…</span>';if(r===null)return'<span style="color:#5d6778" title="상장 전이거나, 수정주가로도 기간 안에 하루 ±30%를 넘는 변동(기준가 조정 정보가 없는 날)이 있어 계산에서 뺌">-</span>';return'<span class="'+cls(r)+'">'+pct(r,1)+"</span>";};
  var h='<table><tr><th class="l">기업</th><th class="l">업종 코드·분류명</th><th>종가</th><th>등락률</th><th>시가총액</th><th>업종 내 비중</th><th>1개월</th><th>'+slLab()+'</th><th>매출액</th><th>영업이익률</th><th class="l">본사</th><th class="l">분석</th></tr>';
  keys.forEach(function(k){var a=g[k].slice().sort(function(x,y){return y.cap-x.cap;}),c=a.reduce(function(s,o){return s+o.cap;},0);
    h+='<tr class="grp"><td class="l" colspan="2">'+k+" "+(codeName(k)||"(분류명 없음)")+' · '+a.length+'개</td><td></td><td class="'+cls(capW(a))+'">'+sg(capW(a),2)+"%</td><td>"+eok(c)+"</td><td>"+fmt(c/capT*100,1)+'%</td><td></td><td>'+(slR?(function(v){return v===null?"-":'<span class="'+cls(v)+'">'+sg(v,1)+"%</span>";})(pw(a)):"")+'</td><td colspan="4"></td></tr>';
    a.forEach(function(o){h+='<tr><td class="l nm"><a href="stock-lookup.html?code='+o.code+'">'+o.name+"</a><small>"+o.code+'</small><span class="tag">'+(o.m==="0"?"코스피":"코스닥")+'</span></td><td class="l">'+o.ind+" "+indFull(o)+"</td><td>"+fmt(o.close)+'</td><td class="'+cls(o.rate)+'">'+sg(o.rate,2)+"%</td><td>"+eok(o.cap)+"</td><td>"+fmt(o.cap/capT*100,2)+'%</td><td class="'+cls(o.r1m)+'">'+pct(o.r1m,1)+'</td><td>'+pc(o)+"</td><td>"+(o.f_sale===undefined?"-":eok(o.f_sale))+"</td><td>"+(o.f_opm===undefined||o.f_opm===null?"-":fmt(o.f_opm,1)+"%")+'</td><td class="l">'+(SIDO[o.sido]?SIDO[o.sido]+" "+o.sgg:"-")+'</td><td class="l go"><a href="tech-analysis.html?code='+o.code+'">차트</a><a href="value-analysis.html?code='+o.code+'">재무</a><a href="'+dartUrl(o.code)+'" target="_blank" rel="noopener">공시↗</a></td></tr>';});});
  $("slT").innerHTML=h+"</table>";}
function slXlsx(){var L=slRows().slice().sort(function(a,b){return a.ind.localeCompare(b.ind)||b.cap-a.cap;}),rows=[["업종별 상장기업 목록 — "+slInd+" "+(S.ind[slInd]||"")],[dt(S.meta.date)+" 종가 기준 · "+L.length+"개 기업 · 분류: 통계청 한국표준산업분류, 기업 업종: 금융감독원 전자공시시스템 상장기업 개황"],[],["종목코드","기업명","시장","중분류","중분류명","소분류","소분류명","세분류","세분류명","세세분류","세세분류명","종가(원)","등락률(%)","시가총액(억 원)","1개월 수익률(%)",slLab()+" 수익률(%)"+(slSpan?" "+dt(slSpan.b)+"→"+dt(slSpan.e):""),"매출액(억 원)","영업이익률(%)","본사 시도","본사 시군구"]];
  L.forEach(function(o){var c=o.ind;rows.push([o.code,o.name,o.m==="0"?"코스피":"코스닥",c.slice(0,2),codeName(c.slice(0,2)),c.slice(0,3),codeName(c.slice(0,3)),c.length>=4?c.slice(0,4):"",c.length>=4?codeName(c.slice(0,4)):"",c.length>=5?c:"",c.length>=5?codeName(c):"",o.close,o.rate,o.cap,nz(o.r1m),nz(slRet(o)),nz(o.f_sale),nz(o.f_opm),SIDO[o.sido]||"",o.sgg]);});
  XLSX_LITE.download("업종별_상장기업_"+slInd+"_"+stamp()+".xlsx",[{name:"기업 목록",head:3,freeze:4,widths:[9,22,8,7,26,7,26,7,26,8,30,11,9,13,11,11,13,10,8,12],rows:rows},FIN?finSrc():srcSheet()]);}
function secBind(){$("slInd").onchange=function(){slInd=this.value;$("slMap").href="map.html?group=sub&ind="+slInd;slTable();};
  Array.prototype.forEach.call($("slLv").children,function(b){b.onclick=function(){slLv=+b.getAttribute("data-l");Array.prototype.forEach.call($("slLv").children,function(x){x.className=x===b?"on":"";});slTable();};});
  Array.prototype.forEach.call($("slMkt").children,function(b){b.onclick=function(){slM=b.getAttribute("data-m");Array.prototype.forEach.call($("slMkt").children,function(x){x.className=x===b?"on":"";});slTable();};});
  $("slPer").innerHTML=SLP.map(function(x){return'<option value="'+x[0]+'"'+(x[0]===slP?" selected":"")+">"+x[1]+"</option>";}).join("");
  $("slPer").onchange=function(){slP=this.value;slLoad();};
  (function(){var iso=function(d){return d.slice(0,4)+"-"+d.slice(4,6)+"-"+d.slice(6,8);},last=S.meta.date;$("slS").min=$("slE").min="2020-01-02";$("slS").max=$("slE").max=iso(last);$("slS").value=iso(slStart("12",last));$("slE").value=iso(last);$("slGo").onclick=slLoad;})();
  xlBtn("slX",slXlsx);slInit();slLoad();}
/* 본사 소재지별 기업 목록 */
var rlM="all",rlSt={k:"cap",d:-1},RL=[];
function rlInit(){rlTable();}
function rlRows(){var q=$("rlQ").value.trim();return R.filter(function(o){return(rlM==="all"||o.m===rlM)&&(!q||o.name.indexOf(q)>=0||(SHORT[o.ind2]||"").indexOf(q)>=0||(S.ind[o.ind]||"").indexOf(q)>=0);});}
function indFull(o){var c=o.ind;return S.ind[c]||S.ind[c.slice(0,4)]||S.ind[c.slice(0,3)]||S.ind[c.slice(0,2)]||"-";}
function rlTable(){var L=rlRows(),capT=L.reduce(function(s,o){return s+o.cap;},0);
  $("rlN").textContent=RegionFilter.label(true)+" · "+fmt(L.length)+"개 기업 · 시가총액 합계 "+eok(capT)+" 원";
  RL=mkTable("rlT",[{id:"rk",s:false,h:"순위",f:function(o,i){return i+1;}},{id:"name",k:"name",h:"기업",l:1,asc:1,cls:function(){return"nm";},f:function(o){return'<a href="stock-lookup.html?code='+o.code+'">'+o.name+"</a><small>"+o.code+'</small><span class="tag">'+(o.m==="0"?"코스피":"코스닥")+"</span>";}},
    {id:"kw",k:function(o){return KW53.short(KW53.of(o.sido));},h:"권역",l:1,asc:1,f:function(o){return KW53.short(KW53.of(o.sido))||"-";}},{id:"sgg",k:function(o){return(SIDO[o.sido]||"")+" "+(o.sgg||"");},h:"본사",l:1,asc:1,f:function(o){return SIDO[o.sido]?SIDO[o.sido]+" "+(o.sgg||""):"-";}},{id:"ind",k:function(o){return indFull(o);},h:"업종(세분류)",l:1,asc:1,f:function(o){return'<span title="'+o.ind+'">'+indFull(o)+"</span>";}},
    {id:"close",k:"close",h:"종가",f:function(o){return fmt(o.close);}},{id:"rate",k:"rate",h:"등락률",cls:function(o){return cls(o.rate);},f:function(o){return sg(o.rate,2)+"%";}},{id:"cap",k:"cap",h:"시가총액",f:function(o){return eok(o.cap);}},
    {id:"r1y",k:"r1y",h:"1년",cls:function(o){return cls(o.r1y);},f:function(o){return pct(o.r1y,1);}},{id:"f_sale",k:"f_sale",h:"매출액",f:function(o){return o.f_sale===undefined?"-":eok(o.f_sale);}},{id:"f_opm",k:"f_opm",h:"영업이익률",f:function(o){return o.f_opm===undefined||o.f_opm===null?"-":fmt(o.f_opm,1)+"%";}},
    {id:"go",s:false,h:"분석",l:1,cls:function(){return"go";},f:function(o){return'<a href="tech-analysis.html?code='+o.code+'">차트</a><a href="value-analysis.html?code='+o.code+'">재무</a><a href="'+dartUrl(o.code)+'" target="_blank" rel="noopener">공시↗</a>';}}],L,rlSt,{onSort:rlTable});}
function rlXlsx(){var L=RL.length?RL:rlRows(),rows=[["본사 소재지별 상장기업 목록 — "+RegionFilter.label(true)],[dt(S.meta.date)+" 종가 기준 · "+L.length+"개 기업 · 본사 소재지: 금융감독원 전자공시시스템 상장기업 개황"],[],["종목코드","기업명","시장","5극3특 권역","본사 시도","본사 시군구","업종 코드","업종","종가(원)","등락률(%)","시가총액(억 원)","1년 수익률(%)","매출액(억 원, 최근 사업연도)","영업이익률(%)"]];
  L.forEach(function(o){rows.push([o.code,o.name,o.m==="0"?"코스피":"코스닥",KW53.name(KW53.of(o.sido)),SIDO[o.sido]||"",o.sgg,o.ind,indFull(o),o.close,o.rate,o.cap,nz(o.r1y),nz(o.f_sale),nz(o.f_opm)]);});
  XLSX_LITE.download("본사소재지_상장기업_"+RegionFilter.label().replace(/\s+/g,"_")+"_"+stamp()+".xlsx",[{name:"기업 목록",head:3,freeze:4,widths:[9,22,8,14,8,12,9,34,11,9,13,11,16,11],rows:rows},FIN?finSrc():srcSheet()]);}
function rlBind(){$("rlQ").oninput=rlTable;
  Array.prototype.forEach.call($("rlMkt").children,function(b){b.onclick=function(){rlM=b.getAttribute("data-m");Array.prototype.forEach.call($("rlMkt").children,function(x){x.className=x===b?"on":"";});rlTable();};});
  xlBtn("rlX",rlXlsx);rlInit();}
function regAgg(list,key,name){var g={};list.forEach(function(o){var k=key(o);if(!k)return;(g[k]=g[k]||[]).push(o);});var all=list.reduce(function(s,o){return s+o.cap;},0);
  return Object.keys(g).map(function(k){var l=g[k],k0=l.filter(function(o){return o.m==="0";}).length,cap=l.reduce(function(s,o){return s+o.cap;},0);return[name(k),l.length,k0,l.length-k0,Math.round(cap),cap/all*100].concat(pers().map(function(p){var v=retW(l,p[0]);return v===null?"":v;})).concat([l.filter(function(o){return o.rate>0;}).length,l.slice().sort(function(a,b){return b.cap-a.cap;}).slice(0,3).map(function(o){return o.name;}).join(", ")]);}).sort(function(a,b){return b[4]-a[4];});}
function regXlsx(){var hd=function(h){return["상장기업 수","유가증권시장","코스닥시장","시가총액(억 원)","비중(%)"].concat(pers().map(function(p){return p[1]+" 수익률(%)";})).concat(["상승 종목 수","시가총액 상위 기업"]);};
  var top=function(t){return[[t],[dt(S.meta.date)+" 종가 기준 · 수익률은 현재 시가총액 가중 · "+KW53.src],[]];};
  var a=top("5극3특 권역별 상장기업(이 사이트 계산)").concat([["권역","구분","구성 시도"].concat(hd())]).concat(regAgg(RA,function(o){return KW53.of(o.sido);},function(k){return k;}).map(function(r){var K=KW53.by[r[0]];return[K.nm,K.t,K.s.map(function(c){return KW53.sido[c];}).join("·")].concat(r.slice(1));}));
  var b=top("본사 시도별 상장기업(이 사이트 계산)").concat([["권역","시도"].concat(hd())]).concat(regAgg(RA,function(o){return SIDO[o.sido]?o.sido:"";},function(k){return k;}).map(function(r){return[KW53.short(KW53.of(r[0])),SIDO[r[0]]].concat(r.slice(1));}));
  var c=top("본사 시군구별 상장기업(이 사이트 계산) — "+RegionFilter.label(true)).concat([["권역","시도","시군구"].concat(hd())]).concat(regAgg(R,function(o){return SIDO[o.sido]?o.sido+"|"+(o.sgg||"(미상)"):"";},function(k){return k;}).map(function(r){var p=r[0].split("|");return[KW53.short(KW53.of(p[0])),SIDO[p[0]],p[1]].concat(r.slice(1));}));
  var w=[8,10,10,10,14,9,9,9,9,9,9,9,10,40];
  XLSX_LITE.download("본사지역별_상장기업_"+stamp()+".xlsx",[{name:"5극3특 권역",head:3,freeze:4,widths:[16,6,22].concat(w.slice(1)),rows:a},{name:"시도",head:3,freeze:4,widths:[14,8].concat(w.slice(1)),rows:b},{name:"시군구",head:3,freeze:4,widths:[14,8,12].concat(w.slice(1)),rows:c},srcSheet([["권역 구분",KW53.src]])]);}

/* ───── 종목 순위 ───── */
var FIN=null,VIEWC="price";
var TABS=[["cap","시가총액","cap",-1,"시가총액이 큰 순서","price"],["up","상승률","rate",-1,"등락률이 높은 순서(거래대금 1억 원 이상)","price"],["down","하락률","rate",1,"등락률이 낮은 순서(거래대금 1억 원 이상)","price"],["amt","거래대금","amt",-1,"거래대금이 많은 순서","price"],["vol","거래량","vol",-1,"거래량이 많은 순서","price"],["turn","회전율","turn",-1,"거래대금 ÷ 시가총액이 큰 순서(손바뀜이 많은 종목)","price"],["hi","52주 최고가 근접","hiGap",-1,"종가가 최근 1년 종가 최고가에 가까운 순서","ret"],["lo","52주 최저가 근접","loGap",1,"종가가 최근 1년 종가 최저가에 가까운 순서","ret"],["r1m","1개월 수익률","r1m",-1,"21거래일 전 종가 대비","ret"],["r1y","1년 수익률","r1y",-1,"252거래일 전 종가 대비","ret"],["ytd","올해 수익률","ytd",-1,"지난해 마지막 거래일 종가 대비","ret"],
 ["sale","매출액","f_sale",-1,"최근 사업연도 매출액이 큰 순서","fund"],["opm","영업이익률","f_opm",-1,"최근 사업연도 영업이익 ÷ 매출액이 높은 순서","fund"],["roe","ROE","f_roe",-1,"자기자본이익률이 높은 순서","fund"],["per","PER 낮은 순","f_per",1,"주가수익비율이 낮은 순서(흑자 기업만)","fund"],["pbr","PBR 낮은 순","f_pbr",1,"주가순자산비율이 낮은 순서(자본 양수 기업만)","fund"],["dy","배당수익률","f_dy",-1,"최근 1년 주당 현금배당 ÷ 종가가 높은 순서","fund"],["sg","매출 증가율","f_saleG",-1,"최근 사업연도 매출액의 전년 대비 증가율","fund"],["prd","기간 수익률","pr",-1,"위 ‘기간 조회’에서 정한 기간의 수익률(미조정 의심 종목 제외)","period"]];
var rankSt={k:"cap",d:-1},LAST=[];
function prep(){var tot={"0":0,"1":0};R.forEach(function(o){tot[o.m]+=o.cap;});R.forEach(function(o){o.w=o.cap/tot[o.m]*100;o.turn=o.cap>0?o.amt/o.cap*100:null;o.hiGap=o.hi>0?(o.close/o.hi-1)*100:null;o.loGap=o.lo>0?(o.close/o.lo-1)*100:null;});}
/* 재무 지표: 재무·가치 분석 화면과 같은 계산 모듈(FACore) */
function prepFin(){if(!FIN||!window.FACore)return;var corpCap={};R.forEach(function(o){var c=FIN.code2crno[o.code];if(c)corpCap[c]=(corpCap[c]||0)+o.cap;});
  R.forEach(function(o){var c=FIN.code2crno[o.code],fm=c&&FIN.firms[c];o.crno=c||"";if(!fm||!Object.keys(fm.y).length)return;
    var A=FACore.analyze({fin:fm.y,capEok:corpCap[c],close:o.close,baseDate:S.meta.date,div:FIN.div[o.code]}),L=A.last;
    o.F=A;o.f_year=L.y;o.f_kind=L.kind==="C"?"연결":"별도";o.f_sale=L.sale/1e8;o.f_op=L.op/1e8;o.f_ni=L.ni/1e8;o.f_eq=L.eq/1e8;o.f_opm=L.opm;o.f_npm=L.npm;o.f_roe=L.roe;o.f_debt=L.debtRatio;o.f_per=A.per;o.f_pbr=A.pbr;o.f_dy=A.dy;o.f_dps=A.dps;o.f_saleG=L.saleG;o.f_cagr=A.cagr5;o.f_peg=A.peg;o.f_roe10=A.roeAvg10;});}
function buildTabs(){prep();prepFin();
  $("tabs").innerHTML=TABS.map(function(t){return'<button data-t="'+t[0]+'"'+(t[0]===tab?' class="on"':"")+(t[5]==="fund"?' class="fund"':"")+">"+t[1]+"</button>";}).join("");
  Array.prototype.forEach.call($("tabs").children,function(b){b.onclick=function(){tab=b.getAttribute("data-t");var t=TABS.filter(function(x){return x[0]===tab;})[0];rankSt.k=t[2];rankSt.d=t[3];VIEWC=t[5];shown=50;markTabs();table();};});
  Array.prototype.forEach.call($("mkt").children,function(b){b.onclick=function(){mkt=b.getAttribute("data-m");shown=50;Array.prototype.forEach.call($("mkt").children,function(x){x.className=x===b?"on":"";});table();};});
  Array.prototype.forEach.call($("viewSeg").children,function(b){b.onclick=function(){VIEWC=b.getAttribute("data-v");markTabs();table();};});
  $("flt").oninput=function(){shown=50;table();};$("more").onclick=function(){shown+=50;table();};markTabs();}
function markTabs(){Array.prototype.forEach.call($("tabs").children,function(x){x.className=(x.getAttribute("data-t")===tab?"on":"")+(TABS.filter(function(t){return t[0]===x.getAttribute("data-t");})[0][5]==="fund"?" fund":"");});Array.prototype.forEach.call($("viewSeg").children,function(x){x.className=x.getAttribute("data-v")===VIEWC?"on":"";});}
function pc(id,k,h,d,lim){return{id:id,k:k,h:h,cls:function(o){return cls(o[k]);},f:function(o){return pct(o[k],d);}};}
function rankCols(){
  var base=[{id:"rk",s:false,h:"순위",f:function(o,i){return i+1;}},
  {id:"name",k:"name",h:"종목명",l:1,asc:1,cls:function(){return"nm";},f:function(o){return'<a href="stock-lookup.html?code='+o.code+'">'+o.name+"</a><small>"+o.code+'</small><span class="tag">'+(o.m==="0"?"코스피":"코스닥")+"</span>"+(o.rate>=29.5?'<span class="tag up">상한가</span>':o.rate<=-29.5?'<span class="tag dn">하한가</span>':"")+(o.hi>0&&o.close>=o.hi?'<span class="tag">52주 최고</span>':"");}},
  {id:"close",k:"close",h:"종가",f:function(o){return fmt(o.close);}},{id:"rate",k:"rate",h:"등락률",cls:function(o){return cls(o.rate);},f:function(o){return sg(o.rate,2)+"%";}},{id:"cap",k:"cap",h:"시가총액",f:function(o){return eok(o.cap);}}];
  var V;
  if(VIEWC==="price")V=[{id:"diff",k:"diff",h:"전일 대비",cls:function(o){return cls(o.diff);},f:function(o){return arrow(o.diff)+fmt(Math.abs(o.diff));}},{id:"vol",k:"vol",h:"거래량",f:function(o){return fmt(o.vol);}},{id:"amt",k:"amt",h:"거래대금",f:function(o){return eok(o.amt);}},{id:"w",k:"w",h:"시장 비중",f:function(o){return fmt(o.w,o.w<0.1?3:2)+"%";}},{id:"turn",k:"turn",h:"회전율",f:function(o){return o.turn===null?"-":fmt(o.turn,2)+"%";}}];
  else if(VIEWC==="ret")V=[pc("hiGap","hiGap","52주 최고 대비",1),pc("loGap","loGap","52주 최저 대비",1),pc("r1m","r1m","1개월",1),pc("r3m","r3m","3개월",1),pc("r6m","r6m","6개월",1),pc("r1y","r1y","1년",1),pc("ytd","ytd","올해",1)];
  else if(VIEWC==="period")V=[{id:"p0",k:"p0",h:"기준 종가",f:function(o){return o.p0?fmt(o.p0):"-";}},{id:"p1",k:"p1",h:"끝 종가",f:function(o){return o.p1?fmt(o.p1):"-";}},
    {id:"pr",k:"pr",h:"기간 수익률",cls:function(o){return cls(o.pr);},f:function(o){return o.prJump?'<span class="tag" title="수정주가로도 기간 안에 하루 ±30% 초과 변동(기준가 조정 정보가 없는 날)">급변 제외</span>':pct(o.pr,2);}},
    {id:"prx",k:"prx",h:"시장 대비",cls:function(o){return cls(o.prx);},f:function(o){return o.prx===null||o.prx===undefined?"-":sg(o.prx,2)+"%p";}},pc("r1y","r1y","1년",1)];
  else V=[{id:"f_year",k:"f_year",h:"사업연도",f:function(o){return o.f_year?o.f_year+"<small> "+o.f_kind+"</small>":"-";}},{id:"f_sale",k:"f_sale",h:"매출액",f:function(o){return o.f_sale===undefined?"-":eok(o.f_sale);}},{id:"f_op",k:"f_op",h:"영업이익",cls:function(o){return o.f_op<0?"dn":"";},f:function(o){return o.f_op===undefined?"-":eok(o.f_op);}},
    {id:"f_opm",k:"f_opm",h:"영업이익률",cls:function(o){return o.f_opm<0?"dn":"";},f:function(o){return o.f_opm===undefined||o.f_opm===null?"-":fmt(o.f_opm,1)+"%";}},{id:"f_saleG",k:"f_saleG",h:"매출 증가율",cls:function(o){return cls(o.f_saleG);},f:function(o){return pct(o.f_saleG,1);}},
    {id:"f_roe",k:"f_roe",h:"ROE",cls:function(o){return o.f_roe<0?"dn":"";},f:function(o){return o.f_roe===undefined||o.f_roe===null?"-":fmt(o.f_roe,1)+"%";}},{id:"f_debt",k:"f_debt",h:"부채비율",f:function(o){return o.f_debt===undefined||o.f_debt===null?"-":fmt(o.f_debt,0)+"%";}},
    {id:"f_per",k:"f_per",h:"PER",f:function(o){return o.f_per===undefined?"-":o.f_per===null?"적자":fmt(o.f_per,1);}},{id:"f_pbr",k:"f_pbr",h:"PBR",f:function(o){return o.f_pbr===undefined||o.f_pbr===null?"-":fmt(o.f_pbr,2);}},{id:"f_dy",k:"f_dy",h:"배당수익률",f:function(o){return o.f_dy===undefined||o.f_dy===null?"-":fmt(o.f_dy,2)+"%";}}];
  var tail=[{id:"ind",k:function(o){return SHORT[o.ind2]||"";},h:"업종",l:1,asc:1,f:function(o){return SHORT[o.ind2]||"-";}},{id:"sido",k:function(o){return(SIDO[o.sido]||"")+" "+o.sgg;},h:"본사",l:1,asc:1,f:function(o){return SIDO[o.sido]?SIDO[o.sido]+" "+o.sgg:"-";}},
  {id:"go",s:false,h:"분석",l:1,cls:function(){return"go";},f:function(o){return'<a href="tech-analysis.html?code='+o.code+'">차트</a><a href="value-analysis.html?code='+o.code+'">재무</a><a href="'+dartUrl(o.code)+'" target="_blank" rel="noopener">공시↗</a>';}}];
  return base.concat(V,tail);}
function table(){
  var q=$("flt").value.trim(),L=R.filter(function(o){return(mkt==="all"||o.m===mkt)&&(!q||o.name.indexOf(q)>=0||o.code.indexOf(q)>=0);});
  if(tab==="up"||tab==="down")L=L.filter(function(o){return o.amt>=1;});
  if(tab==="prd"&&!PR){$("tdesc").textContent="먼저 위 ‘기간 조회’에서 기간을 정해 주십시오.";}
  if(tab==="per")L=L.filter(function(o){return o.f_per!==undefined&&o.f_per!==null&&o.f_per>0;});
  if(tab==="pbr")L=L.filter(function(o){return o.f_pbr!==undefined&&o.f_pbr!==null&&o.f_pbr>0;});
  var t=TABS.filter(function(x){return x[0]===tab;})[0];
  var fnote=VIEWC==="period"?(PR?" 기간: "+dt(PR.b)+" 종가 → "+dt(PR.e)+" 종가.":" 기간을 정하면 이 열이 채워집니다."):VIEWC==="fund"?(FIN?" 재무는 최근 사업연도 요약재무제표(연결 우선, 없으면 별도), PER·PBR은 같은 법인의 보통주·우선주 시가총액 합계 기준입니다.":" 재무 자료를 준비하는 중입니다. 수집이 끝나면 이 열이 채워집니다."):"";
  $("tdesc").textContent=t[1]+": "+t[4]+". 머리글을 누르면 오름·내림차순 정렬하고, ‘차트’는 기술적 분석, ‘재무’는 재무·가치 분석, ‘공시’는 DART 공시 목록으로 갑니다."+fnote;
  $("rankN").textContent=(SC()?RegionFilter.label(true)+" 본사 · ":"")+fmt(L.length)+"개 종목";
  LAST=mkTable("tbl",rankCols(),L,rankSt,{limit:shown,onSort:function(){shown=50;table();}});
  $("more").style.display=LAST.length>shown?"block":"none";}
/* 내려받기 메뉴 */
var XDL=[["price","시세 원자료","금융위원회 원자료 그대로(시가·고가·저가·거래량·상장주식수 포함)"],["ret","시세 + 수익률 계산","비중·회전율·52주·기간 수익률·업종·본사"],["fund","재무 지표(최근 사업연도)","매출·영업이익·순이익·자본·부채 원자료와 영업이익률·ROE·PER·PBR·배당수익률"],["series","재무 시계열(10년, 긴 형식)","종목 × 사업연도 한 줄씩 — 피벗·시계열 분석용"],["div","배당 이력","배당기준일·구분·주당 배당금"]];
function xMenu(){var host=$("rankX");host.style.position="relative";var b=document.createElement("button");b.type="button";b.className="xl";b.innerHTML="<b>X</b>엑셀 내려받기 ▾";host.appendChild(b);
  var m=document.createElement("div");m.className="xmenu";m.hidden=true;m.innerHTML='<p>현재 화면의 시장·거르기·정렬 순서로 전체 종목을 내려받습니다.</p>'+XDL.map(function(x){return'<button type="button" data-x="'+x[0]+'"><b>'+x[1]+"</b><span>"+x[2]+"</span></button>";}).join("");host.appendChild(m);
  b.onclick=function(e){e.stopPropagation();m.hidden=!m.hidden;};document.addEventListener("click",function(e){if(!e.target.closest("#rankX"))m.hidden=true;});
  Array.prototype.forEach.call(m.querySelectorAll("button[data-x]"),function(x){x.onclick=function(){m.hidden=true;var k=x.getAttribute("data-x");if((k==="fund"||k==="series"||k==="div")&&!FIN){alert("재무 자료를 준비하는 중입니다.");return;}({price:xPrice,ret:xRet,fund:xFund,series:xSeries,div:xDiv})[k]();};});}
function allRows(){var q=$("flt").value.trim();var c=rankCols(),st=rankSt,L=R.filter(function(o){return(mkt==="all"||o.m===mkt)&&(!q||o.name.indexOf(q)>=0||o.code.indexOf(q)>=0);});var col=c.filter(function(x){return x.id===st.k;})[0];if(col)L.sort(function(a,b){var x=val(a,col),y=val(b,col);if(x===null||x===undefined)return 1;if(y===null||y===undefined)return -1;return(typeof x==="string"?x.localeCompare(y,"ko"):x-y)*st.d;});return L;}
function nz(v){return v===null||v===undefined||(typeof v==="number"&&!isFinite(v))?"":v;}
function hdr(t,n){return[[t],[dt(S.meta.date)+" 종가 기준 · "+(mkt==="all"?"전체":mkt==="0"?"코스피":"코스닥")+(SC()?" · 지역 범위 "+RegionFilter.label(true):"")+" · "+n+"개 종목"],[]];}
function xPrice(){var L=allRows(),n=13,rows=hdr("상장 종목 시세 원자료(금융위원회 「주식시세정보」)",L.length).concat([S.cols.slice(0,n)]);L.forEach(function(o){rows.push(o.raw.slice(0,n));});
  XLSX_LITE.download("상장종목_시세원자료_"+stamp()+".xlsx",[{name:"시세 원자료",head:3,freeze:4,widths:[9,22,10,11,11,9,11,11,11,13,13,13,15],rows:rows},srcSheet()]);}
function xRet(){var L=allRows(),C=function(nm){return S.cols.indexOf(nm);},rows=hdr("시세 + 수익률(수익률·비중 등은 이 사이트 계산)",L.length).concat([["종목코드","종목명","시장","종가(원)","등락률(%)","시가총액(억 원)","거래대금(억 원)","시장 내 시가총액 비중(%)","회전율(%)","최근 1년 종가 최고(원)","최근 1년 종가 최저(원)","52주 최고 대비(%)","52주 최저 대비(%)","1주(%)","1개월(%)","3개월(%)","6개월(%)","1년(%)","올해(%)","업종 코드","업종(중분류)","본사 시도","본사 시군구"]]);
  L.forEach(function(o){var r=o.raw;rows.push([o.code,o.name,o.m==="0"?"코스피":"코스닥",o.close,o.rate,o.cap,o.amt,o.w,nz(o.turn),r[C("최근 1년 종가 최고(원)")],r[C("최근 1년 종가 최저(원)")],nz(o.hiGap),nz(o.loGap),r[C("1주 수익률(%)")],o.r1m,o.r3m,o.r6m,o.r1y,o.ytd,o.ind,S.ind[o.ind2]||"",SIDO[o.sido]||"",o.sgg].map(nz));});
  XLSX_LITE.download("상장종목_시세수익률_"+stamp()+".xlsx",[{name:"시세 수익률",head:3,freeze:4,widths:[9,22,8,11,9,13,12,12,10,12,12,11,11,9,9,9,9,9,9,9,26,8,12],rows:rows},srcSheet()]);}
function finSrc(){return srcSheet([["재무 출처","금융위원회 「기업 재무정보」 요약재무제표(공공데이터포털 오픈API 15043459, 원자료 금융감독원 전자공시시스템) — 이용허락범위 제한 없음"],["배당 출처","금융위원회 「주식배당정보」(15043284, 원자료 한국예탁결제원) — 공공누리 제2유형(출처표시·비영리)"],["재무 기준","사업연도 요약재무제표, 연결재무제표가 있으면 연결·없으면 별도. 당기순이익·자본총계는 비지배지분 포함"],["비율 계산","영업이익률=영업이익÷매출액, ROE=당기순이익÷기초·기말 자본 평균, 부채비율=부채÷자본, PER=시가총액(같은 법인 보통주·우선주 합계)÷당기순이익, PBR=시가총액÷자본총계, 배당수익률=최근 1년 배당기준일 주당 현금배당 합계÷종가"]]);}
function xFund(){var L=allRows(),rows=hdr("재무 지표 — 최근 사업연도(금액은 공시 원자료, 비율은 이 사이트 계산)",L.length).concat([["종목코드","종목명","시장","법인등록번호","사업연도","재무제표 구분","매출액(억 원)","영업이익(억 원)","당기순이익(억 원)","자본총계(억 원)","영업이익률(%)","순이익률(%)","매출 증가율(%)","ROE(%)","ROE 10년 평균(%)","부채비율(%)","순이익 5년 연평균 증가율(%)","종가(원)","시가총액(억 원)","PER(배)","PBR(배)","PEG","최근 1년 주당 현금배당(원)","배당수익률(%)","업종(중분류)","본사 시도"]]);
  L.forEach(function(o){rows.push([o.code,o.name,o.m==="0"?"코스피":"코스닥",o.crno,nz(o.f_year),nz(o.f_kind),nz(o.f_sale),nz(o.f_op),nz(o.f_ni),nz(o.f_eq),nz(o.f_opm),nz(o.f_npm),nz(o.f_saleG),nz(o.f_roe),nz(o.f_roe10),nz(o.f_debt),nz(o.f_cagr),o.close,o.cap,nz(o.f_per),nz(o.f_pbr),nz(o.f_peg),nz(o.f_dps),nz(o.f_dy),S.ind[o.ind2]||"",SIDO[o.sido]||""]);});
  XLSX_LITE.download("상장종목_재무지표_"+stamp()+".xlsx",[{name:"재무 지표",head:3,freeze:4,widths:[9,22,8,15,8,10,13,13,13,13,10,10,10,9,11,10,12,11,13,9,9,8,13,10,26,8],rows:rows},finSrc()]);}
function xSeries(){var L=allRows(),seen={},rows=hdr("재무 시계열 — 종목 × 사업연도(공시 원자료와 이 사이트 계산 비율)",L.length).concat([["종목코드","종목명","시장","법인등록번호","사업연도","재무제표 구분","매출액(원)","영업이익(원)","법인세차감전순이익(원)","당기순이익(원)","자산총계(원)","부채총계(원)","자본총계(원)","자본금(원)","영업이익률(%)","순이익률(%)","ROE(%)","부채비율(%)","매출 증가율(%)","순이익 증가율(%)","업종(중분류)","본사 시도"]]);
  L.forEach(function(o){if(!o.F||seen[o.crno+o.code])return;seen[o.crno+o.code]=1;var y=FIN.firms[o.crno].y;o.F.rows.forEach(function(r){var v=y[String(r.y)];rows.push([o.code,o.name,o.m==="0"?"코스피":"코스닥",o.crno,r.y,v[8]==="C"?"연결":"별도",nz(v[0]),nz(v[1]),nz(v[2]),nz(v[3]),nz(v[4]),nz(v[5]),nz(v[6]),nz(v[7]),nz(r.opm),nz(r.npm),nz(r.roe),nz(r.debtRatio),nz(r.saleG),nz(r.niG),S.ind[o.ind2]||"",SIDO[o.sido]||""]);});});
  XLSX_LITE.download("상장종목_재무시계열_"+stamp()+".xlsx",[{name:"재무 시계열",head:3,freeze:4,widths:[9,22,8,15,8,8,18,18,18,18,18,18,18,16,10,10,9,10,10,10,26,8],rows:rows},finSrc()]);}
function xDiv(){var L=allRows(),rows=hdr("배당 이력 — 최근 10년(금융위원회 「주식배당정보」 원자료)",L.length).concat([["종목코드","종목명","시장","배당기준일","배당 구분","보통주 주당 배당금(원)"]]);
  L.forEach(function(o){(FIN.div[o.code]||[]).forEach(function(d){rows.push([o.code,o.name,o.m==="0"?"코스피":"코스닥",d[0].slice(0,4)+"-"+d[0].slice(4,6)+"-"+d[0].slice(6),d[2],nz(d[1])]);});});
  XLSX_LITE.download("상장종목_배당이력_"+stamp()+".xlsx",[{name:"배당 이력",head:3,freeze:4,widths:[9,22,8,12,12,16],rows:rows},finSrc()]);}

/* ───── 기간 조회 ───── */
function pBind(){var last=S.meta.date,first="20200102",iso=function(d){return d.slice(0,4)+"-"+d.slice(4,6)+"-"+d.slice(6,8);};
  $("pS").min=$("pE").min=iso(first);$("pS").max=$("pE").max=iso(last);$("pE").value=iso(last);
  $("pPre").innerHTML=Period.presets(last).map(function(p){return'<button data-s="'+p[1]+'" data-e="'+(p[2]||last)+'">'+p[0]+"</button>";}).join("");
  Array.prototype.forEach.call($("pPre").children,function(b){b.onclick=function(){$("pS").value=iso(b.getAttribute("data-s")<first?first:b.getAttribute("data-s"));$("pE").value=iso(b.getAttribute("data-e")>last?last:b.getAttribute("data-e"));Array.prototype.forEach.call($("pPre").children,function(x){x.className=x===b?"on":"";});pRun();};});
  $("pGo").onclick=pRun;$("pS").onchange=$("pE").onchange=function(){Array.prototype.forEach.call($("pPre").children,function(x){x.className="";});};
  /* 공유 링크로 열면 그 기간을 바로 계산(GB.urlState: ?ps=시작일&pe=끝날) */
  var U=window.GB&&GB.urlState,ps=U&&U.get("ps"),pe=U&&U.get("pe");if(ps&&pe&&/^\d{8}$/.test(ps)&&/^\d{8}$/.test(pe)){$("pS").value=iso(ps<first?first:ps);$("pE").value=iso(pe>last?last:pe);pRun();}}
function pRun(){var s=$("pS").value.replace(/-/g,""),e=$("pE").value.replace(/-/g,"");if(!s||!e){$("pOut").innerHTML='<p class="desc">시작일과 끝날을 정해 주십시오.</p>';return;}if(s>e){var t=s;s=e;e=t;}if(window.GB&&GB.urlState)GB.urlState.set({ps:s,pe:e});
  $("pOut").innerHTML='<p class="desc">계산하는 중...</p>';
  Period.returns(s,e).then(function(res){PR=res.span;
    var ixK=J("data/market/daily_long.json");return ixK.then(function(dl){var kp=Period.ixReturn(dl.s.kospi,PR.b,PR.e),kq=Period.ixReturn(dl.s.kosdaq,PR.b,PR.e);
      RA.forEach(function(o){var x=res.r[o.code];o.p0=x?x.p0:null;o.p1=x?x.p1:null;o.prJump=x?x.jump:false;o.pr=x&&!x.jump?x.r:null;var ix=o.m==="0"?kp:kq;o.prx=o.pr!==null&&ix!==null?o.pr-ix:null;});
      KPQ=[kp,kq];pSummary(kp,kq);sectors();heat();region();
      if(VIEWC!=="period"){tab="prd";rankSt.k="pr";rankSt.d=-1;VIEWC="period";markTabs();}table();});
  }).catch(function(err){$("pOut").innerHTML='<p class="desc">'+err.message+"</p>";});}
function pSummary(kp,kq){var L=R.filter(function(o){return o.pr!==null&&o.pr!==undefined;}),up=L.filter(function(o){return o.pr>0;}).length,jn=R.filter(function(o){return o.prJump;}).length;
  var all=retW(L,"pr"),k0=retW(L.filter(function(o){return o.m==="0";}),"pr"),k1=retW(L.filter(function(o){return o.m==="1";}),"pr");
  var srt=L.slice().sort(function(a,b){return b.pr-a.pr;}),top=srt.slice(0,8),bot=srt.slice(-8).reverse();
  var sec=sectorList().filter(function(x){return x.cap>=20000&&x.p_pr!==null;}).sort(function(a,b){return b.p_pr-a.p_pr;});
  function li(o){return'<li><a href="stock-lookup.html?code='+o.code+'">'+GB.escapeHtml(o.name)+'</a> <b class="'+cls(o.pr)+'">'+sg(o.pr,1)+"%</b></li>";}
  $("pOut").innerHTML='<div class="pk">'+[["기간",dt(PR.b)+" 종가 → "+dt(PR.e)+" 종가",PR.days+"거래일"+(PR.first?" · 자료 첫날 기준":"")],["코스피(한국은행)",pct(kp,2),(SC()?SC()+"코스피 종목 가중 ":"시가총액 가중(산출) ")+pct(k0,2)],["코스닥(한국은행)",pct(kq,2),(SC()?SC()+"코스닥 종목 가중 ":"시가총액 가중(산출) ")+pct(k1,2)],["오른 종목",fmt(up/L.length*100,1)+"%",fmt(up)+" / "+fmt(L.length)+"개"],[SC()?SC()+"시가총액 가중":"전 종목 시가총액 가중",pct(all,2),"급변 제외 "+fmt(jn)+"개"]].map(function(x){return"<div><b>"+x[0]+'</b><span class="'+(x[1].charAt(0)==="+"?"up":x[1].charAt(0)==="-"?"dn":"")+'">'+x[1]+"</span><em>"+x[2]+"</em></div>";}).join("")+"</div>"+
   '<div class="pl"><div><h3>많이 오른 종목</h3><ol>'+top.map(li).join("")+'</ol></div><div><h3>많이 내린 종목</h3><ol>'+bot.map(li).join("")+'</ol></div><div><h3>업종(시가총액 2조 원 이상)</h3><ol>'+(sec.length>8?sec.slice(0,4):sec).map(function(x){return"<li>"+x.nm+' <b class="'+cls(x.p_pr)+'">'+sg(x.p_pr,1)+"%</b></li>";}).join("")+"</ol>"+(sec.length>8?'<p style="margin:2px 0 2px 20px;color:#5d6778;font-size:12px">… '+fmt(sec.length)+'개 업종 중 하위 4개</p><ol start="'+(sec.length-3)+'">'+sec.slice(-4).map(function(x){return"<li>"+x.nm+' <b class="'+cls(x.p_pr)+'">'+sg(x.p_pr,1)+"%</b></li>";}).join("")+"</ol>":"")+"</div></div>"+
   '<p class="desc">기간 수익률은 시작일 전 거래일 수정주가 대비 끝날 종가의 변화율(배당 제외 가격 수익률)입니다. 수정주가는 한국거래소가 액면분할·병합, 무상증자, 감자 등으로 기준가를 조정한 날의 비율을 그 전 종가에 곱한 값입니다. 수정주가로도 하루 ±30%를 넘는 변동이 남은 종목은 계산에서 뺍니다. 아래 업종·지역·순위 표에 ‘지정 기간’ 열이 함께 생깁니다.</p>';}

/* ───── 시가총액 지도(업종별로 묶음) ───── */
function color(r){if(r===0)return"#4a4f57";if(r<=-3)return"#1e4f96";if(r>=3)return"#c92a24";if(r<0)return r<=-2?"#3f6fae":r<=-1?"#6b7c93":"#555a63";return r>=2?"#b84a44":r>=1?"#93676a":"#6e5a5c";}
function squarify(items,x,y,w,h,out){if(!items.length||w<=0||h<=0)return;var tot=items.reduce(function(s,i){return s+i.v;},0);if(items.length===1){out.push({o:items[0].o,x:x,y:y,w:w,h:h});return;}
  var short=Math.min(w,h),row=[],rs=0,best=Infinity,i=0;
  function worst(r,s){var side=s/tot*w*h/short,m=0;r.forEach(function(it){var l=it.v/tot*w*h/side,q=Math.max(side/l,l/side);if(q>m)m=q;});return m;}
  for(;i<items.length;i++){var nr=row.concat([items[i]]),ns=rs+items[i].v,wv=worst(nr,ns);if(wv>best)break;row=nr;rs=ns;best=wv;}
  var side=rs/tot*w*h/short,off=0;
  row.forEach(function(it){var l=it.v/rs*short;if(w>=h)out.push({o:it.o,x:x,y:y+off,w:side,h:l});else out.push({o:it.o,x:x+off,y:y,w:l,h:side});off+=l;});
  if(w>=h)squarify(items.slice(i),x+side,y,w-side,h,out);else squarify(items.slice(i),x,y+side,w,h-side,out);}
function treemap(){var el=$("map"),W=el.clientWidth,H=el.clientHeight;
  var L=R.filter(function(o){return mapM==="all"||o.m===mapM;}).sort(function(a,b){return b.cap-a.cap;}).slice(0,mapN),g={};
  L.forEach(function(o){var k=o.ind2||"--";(g[k]=g[k]||[]).push(o);});
  var secs=Object.keys(g).map(function(k){return{v:g[k].reduce(function(s,o){return s+o.cap;},0),o:{k:k,list:g[k]}};}).sort(function(a,b){return b.v-a.v;});
  var sb=[];squarify(secs,0,0,W,H,sb);var html="",lab="";
  sb.forEach(function(b){var hd=b.h>40&&b.w>70?15:0,inner=[];squarify(b.o.list.map(function(o){return{v:o.cap,o:o};}),b.x,b.y+hd,b.w,b.h-hd,inner);
    var sr=capW(b.o.list);
    if(hd)html+='<div style="left:'+b.x+"px;top:"+b.y+"px;width:"+b.w+"px;height:"+hd+'px;background:#1b1e23;border:0;padding:1px 4px;font-size:11px;font-weight:700;color:#cfd6e2;white-space:nowrap;cursor:default">'+(SHORT[b.o.k]||"기타")+' <span style="color:'+(sr>=0?"#ff9a94":"#9cc3ff")+'">'+sg(sr,2)+"%</span></div>";
    inner.forEach(function(c){var o=c.o,big=c.w>60&&c.h>32;html+='<div title="'+o.name+" "+sg(o.rate,2)+"% · 시가총액 "+eok(o.cap)+" 원 · "+(SHORT[o.ind2]||"")+'" data-c="'+o.code+'" style="left:'+c.x+"px;top:"+c.y+"px;width:"+c.w+"px;height:"+c.h+"px;background:"+color(o.rate)+'">'+(c.w>34&&c.h>18?"<b>"+o.name+"</b>"+(big?sg(o.rate,2)+"%":""):"")+"</div>";});
    lab+='<div class="sec" style="left:'+b.x+"px;top:"+b.y+"px;width:"+b.w+"px;height:"+b.h+'px"></div>';});
  el.innerHTML=html+lab;$("mapNote").textContent=(SC()?RegionFilter.label()+" 본사 · ":"")+"업종별로 묶은 시가총액 상위 "+L.length+"개 종목 · 면적은 시가총액, 색은 등락률"; // verify-xss: 확인(코드 안 상수·숫자·이스케이프된 값만)
  Array.prototype.forEach.call(el.querySelectorAll("div[data-c]"),function(d){d.onclick=function(){location.href="stock-lookup.html?code="+d.getAttribute("data-c");};});}
Array.prototype.forEach.call(document.querySelectorAll("[data-mm]"),function(b){b.onclick=function(){mapM=b.getAttribute("data-mm");Array.prototype.forEach.call(document.querySelectorAll("[data-mm]"),function(x){x.className=x===b?"on":"";});treemap();};});
var rz=0;window.addEventListener("resize",function(){clearTimeout(rz);rz=setTimeout(function(){if(R.length)treemap();},150);});

/* ───── 도구: 크게 보기·엑셀 ───── */
function tools(){
  if(window.hallZoom)hallZoom($("mapH"),$("mapWrap"),"시가총액 지도",function(open){$("map").style.height=open?Math.max(420,window.innerHeight-150)+"px":"";mapN=open?300:120;treemap();});
  if(window.hallZoom)hallZoom($("heatH"),$("heat"),"업종별 기간 수익률",null);
  ["sectH","heatH"].forEach(function(h){var d=document.createElement("span");d.className="mk secm";d.innerHTML='<button data-sm="all" class="on">전체</button><button data-sm="0">코스피</button><button data-sm="1">코스닥</button>';$(h).appendChild(d);});
  Array.prototype.forEach.call(document.querySelectorAll("[data-sm]"),function(b){b.onclick=function(){secM=b.getAttribute("data-sm");Array.prototype.forEach.call(document.querySelectorAll("[data-sm]"),function(x){x.className=x.getAttribute("data-sm")===secM?"on":"";});sectors();heat();};});
  xlBtn("sectH",secXlsx);xlBtn("heatH",secXlsx);xMenu();rlBind();secBind();pBind();xlBtn("regionH",regXlsx);
  if(location.hash==="#rank"||location.hash==="#region")setTimeout(function(){var e=document.querySelector(location.hash);if(e)e.scrollIntoView();},300);
}
})();
