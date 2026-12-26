/* 재무·가치 분석 화면(value-analysis.html) — 화면 안에 있던 스크립트를 보안 정책(인라인 실행 금지)에 맞춰 파일로 옮김 */
(function(){
"use strict";
var F=FACore,$=function(i){return document.getElementById(i)},fmt=F.fmt,won=F.won;
var stocks=null,fin=null,DG=null,CUR=null,VP=5;
function dartUrl(c){c=String(c);if(/^\d{6}$/.test(c)&&c.charAt(5)!=="0")c=c.slice(0,5)+"0";return"https://dart.fss.or.kr/dsab007/main.do?autoSearch=Y&option=corp&textCrpNm="+c;}
function jget(u){return window.GB&&GB.json?GB.json(u):fetch(u).then(function(r){if(!r.ok)throw new Error(u);return r.json();});}
function load(){return Promise.all([stocks?stocks:jget("data/market/stocks.json"),fin?fin:jget("data/market/fin.json"),DG?DG:jget("data/market/diag.json").catch(function(){return null;})]).then(function(a){stocks=a[0];fin=a[1];DG=a[2];});}

/* 지표 카드: 묶음별로 값·업종 중앙값·뜻·읽는 법. 평균·증가율 기간은 3·5·10년 중 고른다 */
function kpi(){
  if(!CUR)return;
  var A=CUR.A,L=A.last,R=A.rows,N=VP,by={};R.forEach(function(r){by[r.y]=r;});
  var last=R.filter(function(r){return r.y>L.y-N;}),full=last.length===N;
  var avg=function(k){var v=last.map(function(r){return r[k];}).filter(function(x){return x!==null&&x!==undefined&&isFinite(x);});return full&&v.length===N?v.reduce(function(a,b){return a+b;},0)/N:null;};
  var cg=function(k){var a=by[L.y-N];return a&&a[k]>0&&L[k]>0?(Math.pow(L[k]/a[k],1/N)-1)*100:null;};
  var sh=Number(CUR.row[col("상장주식수(주)")])||0,niN=avg("ni");
  var med=(DG&&DG.med&&DG.med[CUR.ind2])||{};
  var lossN=full?last.filter(function(r){return r.ni!==null&&r.ni<=0;}).length:null;
  var X=function(v,d,u){return v===null||v===undefined||!isFinite(v)?"-":fmt(v,d)+u;};
  var G=[
   ["주가 수준","이익·자산·매출에 비해 지금 값이 비싼가 싼가",[
    ["주가수익비율(PER)",A.per!==null?X(A.per,1,"배"):(L.ni<=0?"적자":"-"),A.per,"per",-1,"시가총액이 1년 순이익의 몇 배인가","낮을수록 이익에 비해 싸게 거래되는 것. 업종마다 보통 수준이 크게 달라 업종 값과 견줘 봅니다. 적자면 계산하지 않습니다."],
    ["PER("+N+"년 평균 이익)",niN>0?X(A.cap/niN,1,"배"):"-",niN>0?A.cap/niN:null,null,-1,"한 해 이익은 들쭉날쭉하므로 "+N+"년 평균 순이익으로 다시 잰 PER","그레이엄은 여러 해 평균 이익으로 볼 것을 권했습니다. 최근 PER과 차이가 크면 올해 이익이 평소와 다르다는 뜻입니다."],
    ["주가순자산비율(PBR)",X(A.pbr,2,"배"),A.pbr,"pbr",-1,"시가총액이 장부상 순자산(자본총계)의 몇 배인가","1배보다 낮으면 회사를 장부 가치보다 싸게 사는 셈. 자산은 적고 기술·브랜드로 버는 기업은 높게 나오기 쉽습니다."],
    ["주가매출비율(PSR)",L.sale>0&&!CUR.finance?X(A.cap/L.sale,2,"배"):"-",L.sale>0&&!CUR.finance?A.cap/L.sale:null,"psr",-1,"시가총액이 1년 매출의 몇 배인가","적자라 PER을 못 쓰는 성장 기업을 견줄 때 씁니다. 이익률이 낮은 업종은 낮게, 높은 업종은 높게 나옵니다."],
    ["배당수익률(최근 1년)",A.dy!==null?X(A.dy,2,"%")+(A.dps?" · 주당 "+fmt(A.dps)+"원":""):"-",A.dy,"dy",1,"지금 값에 사서 1년 동안 받는 현금배당이 몇 %인가","예금 이자처럼 견줘 볼 수 있지만, 배당은 회사 형편에 따라 줄거나 없어질 수 있습니다."]]],
   ["수익성","주주의 돈과 매출로 얼마나 벌고 있나",[
    ["자기자본이익률 ROE("+L.y+")",X(L.roe,1,"%"),L.roe,"roe",1,"주주의 돈(자본) 100원으로 1년에 몇 원을 벌었나","10% 안팎이면 보통, 15%를 꾸준히 넘으면 뛰어나다고 흔히 봅니다(버핏의 기준). 빚을 많이 써도 높아질 수 있어 부채비율과 함께 봅니다."],
    ["ROE "+N+"년 평균",X(avg("roe"),1,"%"),avg("roe"),N===3?"roe3":null,1,"최근 "+N+"년 ROE의 평균","한 해만 좋은 것인지, 여러 해 꾸준한지를 봅니다."],
    ["영업이익률",X(L.opm,1,"%"),L.opm,"opm",1,"매출 100원 중 본업(만들고 파는 일)으로 남긴 이익","높을수록 값을 잘 받거나 비용을 잘 관리하는 것. 업종마다 보통 수준이 다릅니다."],
    ["순이익률",X(L.npm,1,"%"),L.npm,null,1,"매출 100원 중 이자·세금 등을 다 빼고 최종적으로 남긴 이익","영업이익률보다 크게 낮으면 이자 부담이나 일회성 손실이 있었다는 뜻입니다."],
    ["영업이익률 "+N+"년 평균",X(avg("opm"),1,"%"),avg("opm"),null,1,"최근 "+N+"년 영업이익률의 평균","올해 이익률이 평소보다 높은지 낮은지 견줘 봅니다."]]],
   ["성장성","회사가 커지고 있나",[
    ["매출 "+N+"년 연평균 증가율",X(cg("sale"),1,"%"),cg("sale"),N===3?"sale3":null,1,N+"년 전보다 매출이 해마다 평균 몇 %씩 늘었나","물가 상승률(연 2~3%)보다 높으면 실질적으로 커지는 것입니다."],
    ["영업이익 "+N+"년 연평균 증가율",X(cg("op"),1,"%"),cg("op"),N===3?"op3":null,1,N+"년 전보다 본업 이익이 해마다 평균 몇 %씩 늘었나","시작 연도나 마지막 연도가 적자면 계산하지 않습니다."],
    ["순이익 "+N+"년 연평균 증가율",X(cg("ni"),1,"%"),cg("ni"),null,1,N+"년 전보다 최종 이익이 해마다 평균 몇 %씩 늘었나","린치는 이 증가율을 PER과 견줘(PEG) 값이 적당한지 봤습니다."],
    ["매출 증가율("+L.y+")",X(L.saleG,1,"%"),L.saleG,"saleG",1,"바로 전 해보다 매출이 몇 % 늘었나","최근 한 해의 속도입니다. 연평균 증가율과 견줘 빨라졌는지 느려졌는지 봅니다."]]],
   ["안정성","빚 부담과 이익의 꾸준함",[
    ["부채비율",CUR.finance?"-":X(L.debtRatio,0,"%"),CUR.finance?null:L.debtRatio,"debt",-1,"빚(부채)이 자기 돈(자본)의 몇 %인가","100% 아래면 보수적, 200%를 넘으면 부담이 크다고 흔히 봅니다. 금융업은 부채의 성격이 달라 비교하지 않습니다."],
    ["자기자본비율",CUR.finance||!L.ast?"-":X(L.eq/L.ast*100,1,"%"),CUR.finance||!L.ast?null:L.eq/L.ast*100,"eqr",1,"전체 자산 중 자기 돈의 비중","높을수록 빚에 덜 기대고 있다는 뜻입니다."],
    ["최근 "+N+"년 순손실 연도",lossN===null?"-":lossN+"개 연도",lossN,N===5?"loss5":null,-1,"최근 "+N+"년 중 순이익이 0 이하였던 해의 수","0이면 그 기간 내내 흑자. 그레이엄은 10년 내내 흑자를 방어적 투자의 조건으로 들었습니다."],
    ["배당성향(근사)",A.dps>0&&L.ni>0&&sh?X(A.dps*sh/L.ni*100,1,"%"):"-",A.dps>0&&L.ni>0&&sh?A.dps*sh/L.ni*100:null,null,0,"순이익 중 현금배당으로 나눠 준 비율(최근 1년 주당 배당 × 상장주식수 ÷ 순이익)","높으면 이익을 주주에게 많이 돌려주는 것, 낮으면 회사 안에 쌓아 투자하는 것. 우선주·자사주는 반영하지 않은 근사치입니다."]]]
  ];
  var h='<div class="vp" role="group" aria-label="평균·증가율 기간"><span>평균·증가율 기간</span>'+[3,5,10].map(function(n){return '<button data-n="'+n+'"'+(n===VP?' class="on"':"")+">"+n+"년</button>";}).join("")+(full?"":'<em>재무 자료가 '+last.length+'년치라 '+N+'년 값은 계산하지 않습니다</em>')+"</div>";
  G.forEach(function(g){
    h+='<div class="kg"><h3>'+g[0]+"<small>"+g[1]+'</small></h3><div class="kgrid">';
    g[2].forEach(function(c){
      var m=c[3]?med[c[3]]:undefined,cmp="";
      if(m!==undefined&&m!==null&&c[2]!==null&&c[2]!==undefined&&isFinite(c[2])){var d=c[2]-m,unit=/배$/.test(c[1])?"배":/연도/.test(c[1])?"개":"%";cmp='<div class="km">업종 중앙값 <b>'+fmt(m,unit==="배"?2:1)+(unit==="개"?"개 연도":unit)+'</b> · 이 종목이 <span class="'+(Math.abs(d)<1e-9?"":(d>0)?"hi":"lo")+'">'+(Math.abs(d)<1e-9?"같음":d>0?"높음":"낮음")+"</span></div>";}
      else if(c[3])cmp='<div class="km">업종 비교 값 없음</div>';
      h+='<div class="kc"><div class="kt">'+c[0]+'</div><div class="kn">'+c[1]+"</div>"+cmp+'<p class="kd">'+c[5]+'</p><p class="kh"><b>읽는 법</b>'+c[6]+"</p></div>";
    });
    h+="</div></div>";
  });
  $("kpi").innerHTML=h; // verify-xss: 확인(코드 안 상수·숫자)
  Array.prototype.forEach.call($("kpi").querySelectorAll(".vp button"),function(b){b.onclick=function(){VP=+b.getAttribute("data-n");kpi();};});
}
function col(n){return stocks.cols.indexOf(n);}
function cls(v){return v>0?"up":v<0?"dn":"";}
function pct(v,d){return v===null||v===undefined?"-":fmt(v,d===undefined?1:d)+"%";}
function res(r){return '<span class="'+(r==="충족"?"ok":r==="미충족"?"ng":"na")+'">'+r+'</span>';}

function show(code){
  $("msg").textContent="불러오는 중...";
  load().then(function(){
    var row=null,ci=col("종목코드");
    for(var i=0;i<stocks.rows.length;i++)if(stocks.rows[i][ci]===code){row=stocks.rows[i];break;}
    if(!row){$("msg").textContent="종목을 찾지 못했습니다.";return;}
    var crno=fin.code2crno[code],fm=crno&&fin.firms[crno];
    if(!fm||!Object.keys(fm.y).length){$("out").style.display="none";$("msg").textContent="이 종목은 공시 요약재무제표를 찾지 못했습니다(외국 기업, 원화가 아닌 재무제표, 신규 상장 등).";return;}
    $("msg").textContent="";
    var ind=String(row[col("업종 코드(한국표준산업분류)")]||""),finance=/^6[456]/.test(ind);
    var capAll=0,nCls=0,cc=col("시가총액(억 원)");
    stocks.rows.forEach(function(r){if(fin.code2crno[r[ci]]===crno){capAll+=Number(r[cc])||0;nCls++;}});
    var A=F.analyze({fin:fm.y,capEok:capAll,close:row[col("종가(원)")],baseDate:stocks.meta.date,div:fin.div[code],finance:finance});
    var L=A.last;
    $("out").style.display="block";
    $("nm").textContent=row[col("종목명")];
    $("meta").innerHTML='<a href="'+dartUrl(code)+'" target="_blank" rel="noopener" style="font-weight:700">DART 공시·사업보고서 ↗</a> · '+code+" · "+(Number(row[col("시장(0 유가증권·1 코스닥)")])===0?"유가증권시장":"코스닥시장")+" · 재무 "+L.y+"년 "+(L.kind==="C"?"연결":"별도")+" 기준"+(function(){var sd=String(row[col("본사 시도 코드")]||""),sgg=row[col("본사 시군구")]||"",kw=window.KW53?KW53.of(sd):"";return kw?' · 본사 <a href="stock-lookup.html?code='+code+'">'+KW53.short(kw)+" · "+KW53.sido[sd]+" "+sgg+"</a>":"";})();
    $("px").textContent="종가 "+fmt(row[col("종가(원)")])+"원 · 시가총액 "+won(Number(row[cc])*1e8)+" ("+stocks.meta.date.slice(0,4)+"."+stocks.meta.date.slice(4,6)+"."+stocks.meta.date.slice(6)+")";
    var w=[];
    if(finance)w.push("금융업(업종 코드 "+ind+")은 예금·보험부채 등 부채의 성격이 달라 부채비율과 그레이엄 재무상태 기준을 일반 기업과 같이 읽기 어렵습니다.");
    if(nCls>1)w.push("이 법인은 상장 종목이 "+nCls+"개(보통주·우선주 등)라 주가 비율은 이들의 시가총액을 합한 "+won(A.cap)+"으로 계산했습니다.");
    $("warn").innerHTML=w.map(function(t){return '<div class="warn">'+t+'</div>';}).join("");
    CUR={A:A,row:row,code:code,finance:finance,ind2:ind.slice(0,2)};kpi();
    $("kindNote").textContent=A.rows.some(function(r){return r.kind!==L.kind;})?"일부 연도는 연결·별도 구분이 다름(표 참조)":"";
    chart(A.rows);
    var R=A.rows.slice(-11),t='<table><tr><th class="l">사업연도</th>';
    R.forEach(function(r){t+="<th>"+r.y+(r.kind==="S"?"<br><small>별도</small>":"")+"</th>";});t+="</tr>";
    [["매출액","sale",won],["영업이익","op",won],["당기순이익","ni",won],["자본총계","eq",won],["부채총계","dbt",won],
     ["매출 증가율","saleG",function(v){return pct(v);}],["영업이익률","opm",function(v){return pct(v);}],     ["ROE","roe",function(v){return pct(v);}],["└ 순이익률(기말 분해)","npm",function(v){return pct(v);}],["└ 총자산회전율","turn",function(v){return fmt(v,2)+"회";}],["└ 재무레버리지","lev",function(v){return fmt(v,2)+"배";}],["부채비율","debtRatio",function(v){return pct(v,0);}]].forEach(function(m){
      t+='<tr><td class="l">'+m[0]+"</td>";R.forEach(function(r){var v=r[m[1]];t+='<td class="'+(v<0?"dn":"")+'">'+(v===null||v===undefined?"-":m[2](v))+"</td>";});t+="</tr>";});
    $("tbl").innerHTML=t+"</table>";
    var g='<table><tr><th class="l">기준</th><th class="l">원전의 내용</th><th>이 종목</th><th>대조</th><th class="l">비고</th></tr>';
    A.graham.forEach(function(x){g+='<tr><td class="l">'+x.k+'</td><td class="l">'+x.std+"</td><td>"+x.val+"</td><td>"+res(x.res)+'</td><td class="l">'+(x.why||"")+"</td></tr>";});
    $("graham").innerHTML=g+"</table>";
    var l='<p><span class="type">'+A.lynchType+"</span> <span class=\"note\">— "+A.lynchBasis+(A.assetTag?" · 자산형 참고(PBR "+fmt(A.pbr,2)+"배)":"")+"</span></p>";
    l+='<table><tr><th class="l">항목</th><th>이 종목</th><th class="l">린치의 설명(제13장)</th></tr>';
    l+='<tr><td class="l">PER ÷ 순이익 연평균 증가율(PEG)</td><td>'+(A.peg!==null?fmt(A.peg,2):"-")+'</td><td class="l">적정 가격 기업의 PER은 이익 증가율과 비슷함. 증가율의 절반이면 매우 긍정적, 두 배면 매우 부정적인 신호로 봄</td></tr>';
    l+='<tr><td class="l">(증가율 + 배당수익률) ÷ PER</td><td>'+(A.lynchRatio!==null?fmt(A.lynchRatio,2):"-")+'</td><td class="l">1 미만은 부족, 1.5는 보통, 2 이상이 찾는 수준이라고 설명함</td></tr>';
    l+='<tr><td class="l">부채비율</td><td>'+pct(L.debtRatio,0)+'</td><td class="l">재무상태표가 튼튼한지(부채가 자본에 비해 적은지) 확인하라고 함</td></tr></table>';
    if(A.peg===null)l+='<p class="note">PEG는 PER이 있고(흑자) 5년 순이익 연평균 증가율이 양수일 때만 계산합니다.</p>';
    $("lynch").innerHTML=l;
    var b='<table><tr><th class="l">항목</th><th>이 종목</th><th class="l">계산</th></tr>';
    b+='<tr><td class="l">자기자본이익률 10년 평균</td><td>'+(A.roeAvg10!==null?pct(A.roeAvg10):"-")+'</td><td class="l">최근 '+A.roeYears+'개 연도 ROE의 단순 평균</td></tr>';
    b+='<tr><td class="l">순이익 흑자 지속</td><td>'+(A.span10>=10?(A.lossYears10===0?"10년 모두 흑자":"적자 "+A.lossYears10+"개 연도"):"자료 "+A.span10+"년 중 적자 "+A.lossYears10+"개 연도")+'</td><td class="l">최근 10개 사업연도</td></tr>';
    b+='<tr><td class="l">영업이익률 변동(표준편차)</td><td>'+(A.opmStd!==null?fmt(A.opmStd,1)+"%p":"-")+'</td><td class="l">작을수록 해마다 이익률이 고름</td></tr>';
    b+='<tr><td class="l">부채비율</td><td>'+pct(L.debtRatio,0)+'</td><td class="l">'+L.y+'년 말 부채총계 ÷ 자본총계</td></tr></table>';
    $("buffett").innerHTML=b;
    var dv=(fin.div[code]||[]).slice().reverse();
    $("div").innerHTML=dv.length?'<table><tr><th>배당기준일</th><th>구분</th><th>보통주 주당 배당금</th></tr>'+dv.map(function(d){return "<tr><td>"+d[0].slice(0,4)+"."+d[0].slice(4,6)+"."+d[0].slice(6)+"</td><td>"+d[2]+"</td><td>"+(d[1]!==null?fmt(d[1])+"원":"-")+"</td></tr>";}).join("")+"</table>":'<p class="note">최근 10년 배당 기록이 없습니다.</p>';
  }).catch(function(){$("msg").textContent="상장기업 재무 자료를 처음 받는 중입니다. 수집과 검증이 끝나면 이 화면에 표시됩니다.";});
}

var SV="http://www.w3.org/2000/svg";
function el(p,n,a,t){var e=document.createElementNS(SV,n);for(var k in a)e.setAttribute(k,a[k]);if(t!==undefined)e.textContent=t;p.appendChild(e);return e;}
function chart(rows){
  var s=$("c1");s.innerHTML="";rows=rows.slice(-11);
  var W=960,H=260,m={l:80,r:50,t:10,b:24},n=rows.length;
  var hi=0,lo=0;rows.forEach(function(r){[r.sale,r.ni].forEach(function(v){if(v!==null){if(v>hi)hi=v;if(v<lo)lo=v;}});});
  if(hi===lo)hi=lo+1;
  var y=function(v){return m.t+(hi-v)/(hi-lo)*(H-m.t-m.b);};
  var rh=-Infinity,rl=Infinity;rows.forEach(function(r){if(r.roe!==null){rh=Math.max(rh,r.roe);rl=Math.min(rl,r.roe);}});
  if(rh===-Infinity){rh=1;rl=0;}rl=Math.min(rl,0);rh=Math.max(rh,0);if(rh===rl)rh=rl+1;
  var y2=function(v){return m.t+(rh-v)/(rh-rl)*(H-m.t-m.b);};
  for(var k=0;k<=4;k++){var v=lo+(hi-lo)*k/4;el(s,"line",{x1:m.l,x2:W-m.r,y1:y(v),y2:y(v),stroke:"#e3e5e9"});el(s,"text",{x:m.l-6,y:y(v)+4,"text-anchor":"end","font-size":11,fill:"#555"},won(v).replace(" 원",""));
    var v2=rl+(rh-rl)*k/4;el(s,"text",{x:W-m.r+6,y:y2(v2)+4,"font-size":11,fill:"#a65f00"},fmt(v2,0)+"%");}
  el(s,"line",{x1:m.l,x2:W-m.r,y1:y(0),y2:y(0),stroke:"#888"});
  var bw=(W-m.l-m.r)/n,pts="";
  rows.forEach(function(r,i){var x=m.l+bw*i;
    [[r.sale,"#9fb3c8",0.12],[r.ni,"#1d3557",0.52]].forEach(function(b){if(b[0]===null)return;var t=y(Math.max(b[0],0)),bt=y(Math.min(b[0],0));el(s,"rect",{x:x+bw*b[2],y:t,width:bw*0.36,height:Math.max(0.5,bt-t),fill:b[1]});});
    el(s,"text",{x:x+bw/2,y:H-6,"text-anchor":"middle","font-size":11,fill:"#555"},r.y);
    if(r.roe!==null)pts+=(pts?"L":"M")+(x+bw/2).toFixed(1)+" "+y2(r.roe).toFixed(1);});
  if(pts)el(s,"path",{d:pts,fill:"none",stroke:"#e07b00","stroke-width":2});
}

$("q").addEventListener("input",function(){
  var q=this.value.trim();if(!q){$("hits").innerHTML="";return;}
  load().then(function(){var ci=col("종목코드"),ni=col("종목명"),hit=[];
    for(var i=0;i<stocks.rows.length&&hit.length<20;i++){var r=stocks.rows[i];if(r[ni].indexOf(q)>=0||r[ci].indexOf(q)>=0)hit.push(r);}
    $("hits").innerHTML=hit.map(function(r){return '<a data-c="'+r[ci]+'">'+r[ni]+" ("+r[ci]+")</a>";}).join("")||'<span class="note">검색 결과가 없습니다.</span>';
    Array.prototype.forEach.call($("hits").querySelectorAll("a"),function(a){a.onclick=function(){$("hits").innerHTML="";history.replaceState(null,"","?code="+a.getAttribute("data-c"));show(a.getAttribute("data-c"));};});
  }).catch(function(){$("msg").textContent="자료를 불러오지 못했습니다.";});
});
if(window.hallZoom)hallZoom($("fH"),$("fWrap"),"재무 추이",null);
StockPicker.mount("spk",{onPick:function(c){$("hits").innerHTML="";history.replaceState(null,"","?code="+c);show(c);}});
if(window.SmartFind)SmartFind.attach("q",{onPick:function(c){history.replaceState(null,"","?code="+c);show(c);}});
var p=new URLSearchParams(location.search).get("code");
show(p&&/^[0-9A-Za-z]{6}$/.test(p)?p:"005930");
})();
