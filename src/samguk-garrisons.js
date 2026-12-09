// A garrison belongs to a force at one stronghold. Personal travel, provisions and
// territorial control are never themselves evidence that a force arrived or left.
// Whether a passage really says so is judged by the analysis model (see `claim` below).
// The sentence patterns in this file are used only to fill the garrison list of results
// saved by old versions, which had no garrison list of their own.
const esc = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const alternatives = values => [...new Set(values.filter(Boolean))].sort((a,b) => b.length-a.length).map(esc).join('|');
const unit = '(?:驻军|駐軍|守军|守軍|军队|軍隊|部队|部隊|兵马|兵馬|兵力|部曲|部众|部眾|所部|旧部|舊部|军|軍|兵|部下军士|병력|군대|주둔군|수비군|부대|군)';
const station = '(?:驻扎|駐紮|驻守|駐守|屯驻|屯駐|屯守|镇守|鎮守|驻|駐|屯兵|扎营|紮營|戍守|留守|屯)';
const withdraw = '(?:撤出|撤离|撤離|撤走|撤回|撤军|撤軍|退走|离开|離開|撤兵)';
const all = '(?:全部|全数|全數|全军|全軍|悉数|悉數|尽数|盡數|无一留守|無一留守)';
const status = '(?:(?:仍然|仍旧|仍舊|仍|已經|已经|如今|现今|現今|现在|現在|现|現|已|正|继续|繼續|照旧|照舊|奉命|确已|確已|一部|主力|部队|部隊|另行|另|各自|分别|分別|还|還|皆|都|只|仅|僅|在|于|於|往)\\s*)*';
const suffix = '(?!之?粮仓|之?糧倉|之?粮道|之?糧道|的粮道|的糧道|人氏|籍贯|籍貫)';
const speculative = /尚未|未曾|未能|未准|未獲|未获|未派|未驻|未駐|未撤|未分|未留|未遣|未屯|未守|没有|沒有|并未|並未|并非|並非|并不|並不|不曾|不会|不會|不准|不可|不肯|不能|打算|拟将|擬將|企图|企圖|计划|計劃|准备|準備|欲|将要|將要|即将|即將|意欲|如果|倘若|假如|设若|設若|有意|扬言|揚言|声称|聲稱|拒绝|拒絕|谣言|謠言|曾经|曾經|以前|昔日|从前|從前|过去|過去|曾驻|曾駐|原驻|原駐|原本|若|将驻|將駐|将撤|將撤|계획|예정|가정|거절|소문|과거|예전|아직|하지 않|하지 못|하려|할 생각|할 뜻|할 경우/;
const partial = /部分|一半|半数|半數|一部(?!落)|少数|少數|一些|若干|一队|一隊|并非全部|並非全部|일부|절반|한 부대/;
const noUnit = /未带(?:随军|兵)|未帶(?:隨軍|兵)|未携兵|未攜兵|只身|独自|獨自|혼자|병력 없이/;
const nominalTroops = '(?:那|所辖|所轄|麾下|属下|屬下|的|之|驻防的|駐防的|驻守的|駐守的|驻扎的|駐紮的|[数數千百十万萬多余餘名些个余餘0-9])*';
// A named commander of the force (or its leader in person) who leads, splits off or leaves troops
// and has them hold a stronghold: 高顺分兵屯守小沛. The commander's own whereabouts are not tracked.
const then = '(?:遂|乃|即|亦|复|復|又|便|因|则|則|于是|於是|随即|隨即|仍|已|另|亲自|親自|自|等)*';
const lead = '(?:分|率|引|领|領|将|將|勒|留|遣|拨|撥|带|帶|督|统|統|以)[^，,。；;！？!?\\n]{0,10}?(?:兵|军|軍|部|众|眾|骑|騎|人|卒)';
const compound = /^(?:夏侯|诸葛|諸葛|司马|司馬|公孙|公孫|太史|皇甫|欧阳|歐陽|令狐|淳于|上官|东方|東方|尉迟|尉遲|慕容|宇文|轩辕|軒轅|鲜于|鮮于)/u;
const hanName = /^[㐀-鿿]{2,4}$/u;
// 高顺 → 顺. Accepted only at the head of a clause, and only when the full name is written nearby.
const givenName = name => hanName.test(name) ? name.slice(compound.test(name) ? 2 : 1) : '';
// 曹操 → 曹军: the usual short name of a leader's army. Taken from the leader's own name only, never from a courtesy name or title.
const surnames = names => [...new Set(names.filter(n => hanName.test(n)).map(n => n.slice(0, compound.test(n) ? 2 : 1)))];
function patterns(forceNames,placeNames,commanders=[],given=[],ownNames=[]) {
  const force='(?:'+alternatives(forceNames)+')', place='(?:'+alternatives(placeNames)+')'+suffix;
  const short=alternatives(surnames(ownNames));
  const army='(?:'+force+'\\s*(?:的|之|麾下|휘하의?|의)?\\s*'+unit+(short?'|(?<![\\u3400-\\u9fff])(?:'+short+')(?:军|軍)':'')+')';
  const head='(?:'+alternatives([...forceNames,...commanders])+(given.length?'|^(?:'+alternatives(given)+')':'')+')';
  const withArmy='(?:'+army+'|'+force+'(?:亲自|親自)?(?:率领?|率領|带领?|帶領|带|帶)(?:大军|大軍|军|軍|兵|部))';
  const at=place+'(?:城内|城內|城中|城|境内|境內)?';
  const modalKO='(?:은|는|이|가|도|에|에서|의|을|를|으로|로|에다)?\\s*';
  const koAt=at+modalKO, koArmy=army+modalKO;
  const inPlace=at+'(?:的|之|城中之|城内的|城內的)?';
  const re = parts => new RegExp(parts.join('|'),'u');
  return {
    army:new RegExp('^(?:当日|當日|当时|當時|如今|随后|隨後|次日|今日|目前|此时|此時)?'+withArmy,'u'),
    leader:new RegExp('^'+force+'(?:仍|在|坐镇|坐鎮|率|派|遣|驻|駐)','u'),
    station:re([
      withArmy+status+station+status+at,
      withArmy+status+'(?:在|于|於)'+at+status+station,
      inPlace+army+status+'(?:仍在|驻守本城|駐守本城|驻扎城中|駐紮城中|留守本城|驻扎$|駐紮$|驻守$|駐守$)',
      // A named body of soldiers "in Xiaopei" is affirmative even in a sentence about feeding it.
      place+force+nominalTroops+'(?:骄兵悍卒|驕兵悍卒|守军|守軍|驻军|駐軍|部队|部隊|兵马|兵馬|军队|軍隊)',
      head+'(?:军|軍)?'+then+lead+then+'(?:'+station+'|守)'+status+at,
      koArmy+'(?:현재\\s*|계속\\s*|여전히\\s*|이미\\s*)*'+koAt+'(?:계속\\s*|여전히\\s*)*(?:주둔|배치되|남아 있|진을 쳤)',
      koAt+koArmy+'(?:계속\\s*|여전히\\s*)*(?:주둔|배치되|남아 있|진을 쳤)'
    ]),
    // Only an explicit unit anaphor can carry the lead force across a comma.
    detachment:new RegExp('^(?:(?:其|该|該)(?:所部|部队|部隊|军|軍|部)|另一半|其余部队|其餘部隊|(?:另|同时另|同時另)(?:遣|派)(?:一支|一部|一队|一隊|部分|兵马|兵馬|兵|军|軍))[兵马馬力队隊]{0,3}'+status+station+status+at,'u'),
    seat:new RegExp(force+status+'(?:在|于|於)?'+at+'(?:坐镇|坐鎮)','u'),
    withdraw:re([
      inPlace+army+status+all+status+withdraw,
      withArmy+status+all+status+'(?:从|從|自)'+at+status+withdraw,
      force+station+at+'(?:之|的)?(?:兵|军|軍|部队|部隊)'+status+all+status+'(?:从|從|自)'+at+status+withdraw,
      withArmy+status+'(?:从|從|自)'+at+status+all+status+withdraw,
      withArmy+status+all+status+'(?:撤出|撤离|撤離|离开|離開)'+at,
      at+'(?:城内|城內|城中)?(?:已|现已|現已)?(?:不再有|不再留有|再无|再無|已无|已無)'+army,
      koAt+koArmy+'(?:모두|전부|전원|전군이?)\\s*(?:철수|떠났|빠져나)',
      koArmy+koAt+'(?:모두|전부|전원)\\s*(?:철수|떠났|빠져나)'
    ])
  };
}
function evidence(quote,rx,action) {
  const sections=[...quote.matchAll(/[^，,。；;！？!?\n]+/gu)];
  let best=-1;
  function eligible(text){return !speculative.test(text)&&!noUnit.test(text);}
  for(let i=0;i<sections.length;i++){
    const part=sections[i],text=part[0].trim();if(!eligible(text))continue;
    const match=(action==='withdraw'?rx.withdraw:rx.station).exec(text);
    if(match && !(action==='withdraw'&&partial.test(text)))best=part.index+match.index;
    if(action!=='station')continue;
    const before=sections[i-1],next=sections[i+1];
    const linked=(one,two)=>one&&two&&/^[，,]\s*$/u.test(quote.slice(one.index+one[0].length,two.index));
    if(linked(before,part) && eligible(before[0]) && (rx.army.test(before[0])||rx.leader.test(before[0])) && rx.detachment.test(text))
      best=part.index;
    // A commander seated at A and their explicitly detached unit at B. Personal presence alone is silent.
    if(linked(part,next)&&rx.seat.test(text)&&eligible(next[0])&&/^(?:其(?:部|军|軍)|另(?:派|遣))[^，。]{0,10}(?:驻|駐|屯)/u.test(next[0].trim()))
      best=part.index;
  }
  return best;
}
export function resolveGarrisons({claims,people=[],places=[],locate,forms,placeForms,mark,order,known,officers,before,ownName}) {
  const result=new Map(),cache=new Map(),forceNames=new Map(),sites=new Map();
  function aliases(force){
    if(!forceNames.has(force))forceNames.set(force,known(force)?[force,...forms(force)].filter(Boolean):[]);
    return forceNames.get(force);
  }
  function site(place){
    if(!sites.has(place)){
      const loc=locate(place);
      sites.set(place,loc?.city?{loc,names:[place,...placeForms(loc)].filter(Boolean)}:null);
    }
    return sites.get(place);
  }
  function accept(force,place,action,source) {
    if(!force||!place||!['station','withdraw'].includes(action)||!source?.ok||!source.quote)return;
    const names=aliases(force),stronghold=site(place);if(!names.length||!stronghold)return;
    // Commanders who served this force when the quoted event happened, as far as they are named around the quote.
    const text=(before?String(before(source)||''):'')+source.quote;
    const commanders=officers?[...new Set(officers(force,source,text).flat().filter(n=>hanName.test(n)))]:[];
    const given=[...new Set(commanders.filter(n=>text.includes(n)).map(givenName).filter(Boolean))];
    const {loc}=stronghold,key=JSON.stringify([force,loc.areas,loc.city,commanders,given]);
    if(!cache.has(key))cache.set(key,patterns(names,stronghold.names,commanders,given,ownName?[ownName(force)].flat().filter(Boolean):[]));
    const offset=evidence(source.quote,cache.get(key),action);if(offset<0)return;
    const entry={force,place:loc.city,loc,action,quote:source.quote,at:source.at,sourceOrder:source.sourceOrder??null,anchor:source.anchor??null,mid:source.mid??null,msig:source.msig??null,ok:true};
    const seq=Number(order(source))||0,prev=result.get(key);
    if(!prev||seq>prev.seq||(seq===prev.seq&&entry.quote===prev.entry.quote&&offset>prev.offset)){
      result.set(key,{entry,seq,offset,tie:false});
    }else if(seq===prev.seq&&entry.action!==prev.entry.action&&(entry.quote!==prev.entry.quote||offset===prev.offset)){
      prev.tie=true;
    }
  }
  // What the model itself reports as stationed or withdrawn is taken as its judgement. The sentence is not
  // parsed again: only the force (known to the lexicon), the stronghold (a city on the map) and the quote
  // (found in the text that was sent — source.ok) are checked. If one answer says both "station" and
  // "withdraw" for the same force at the same stronghold, neither is used: which one is current is the
  // model's call, and response order or position in the text does not decide it.
  function claim(force,place,action,source) {
    if(!force||!place||!['station','withdraw'].includes(action)||!source?.ok||!source.quote)return;
    const stronghold=site(place);if(!aliases(force).length||!stronghold)return;
    const {loc}=stronghold,key=JSON.stringify([force,loc.areas,loc.city]),prev=result.get(key);
    if(!prev)result.set(key,{entry:{force,place:loc.city,loc,action,quote:source.quote,at:source.at,sourceOrder:source.sourceOrder??null,anchor:source.anchor??null,mid:source.mid??null,msig:source.msig??null,ok:true},tie:false});
    else if(prev.entry.action!==action)prev.tie=true;
  }
  if(Array.isArray(claims)){
    for(const item of claims)if(item)claim(item.force,item.place,item.action,mark(item));
  }else{
    const leaders=new Set(people.map(p=>p.name).concat(places.map(p=>p.ruler)).filter(Boolean));
    const locations=new Set(people.map(p=>p.where).concat(places.map(p=>p.place)).filter(Boolean));
    const seen=new Set();
    for(const citation of [...people,...places]){
      if(!citation.ok||!citation.quote)continue;
      const id=JSON.stringify([citation.at,citation.sourceOrder,citation.quote]);
      if(seen.has(id))continue;
      seen.add(id);
      const localPlaces=[...locations].filter(p=>site(p)?.names.some(n=>citation.quote.includes(n)));
      if(!localPlaces.length)continue;
      for(const force of leaders){
        if(!aliases(force).some(n=>citation.quote.includes(n)))continue;
        for(const place of localPlaces)accept(force,place,'station',citation);
      }
    }
  }
  return [...result.values()].filter(x=>!x.tie).map(x=>x.entry);
}
