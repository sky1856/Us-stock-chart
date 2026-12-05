/* Stable full-room cast for the private meeting stage, independent of speech order. */
(function (w) {
  'use strict';
  var states = new WeakMap(), alphaCache=new Map();
  // Sample only same-origin artwork already displayed in the private stage.
  function silhouette(img) {
    var src=img.currentSrc||img.src;
    if(!img.naturalWidth||!img.naturalHeight||!src)return null;
    try { if(new URL(src,w.location.href).origin!==w.location.origin)return null; }catch(e){return null;}
    if(alphaCache.has(src))return alphaCache.get(src);
    var b=null;
    try {
      var ratio=img.naturalWidth/img.naturalHeight, scale=240/Math.max(img.naturalWidth,img.naturalHeight);
      var c=document.createElement('canvas'), W=Math.max(2,Math.round(img.naturalWidth*scale)), H=Math.max(2,Math.round(img.naturalHeight*scale));
      c.width=W;c.height=H;
      var g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0,W,H);
      var data=g.getImageData(0,0,W,H).data,xs=new Uint16Array(W),ys=new Uint16Array(H);
      for(var y=0;y<H;y++)for(var x=0;x<W;x++)if(data[(y*W+x)*4+3]>=72){xs[x]++;ys[y]++;}
      var x0=0,y0=0,x1=W-1,y1=H-1;
      while(x0<=x1&&xs[x0]<2)x0++;while(x1>=x0&&xs[x1]<2)x1--;
      while(y0<=y1&&ys[y0]<2)y0++;while(y1>=y0&&ys[y1]<2)y1--;
      if(x1-x0>=2&&y1-y0>=H*.22){
        var left=x0/W,right=(x1+1)/W,last=(y1+1)/H,tall=(y1-y0+1)/H,aspect=(right-left)*ratio/tall;
        if(aspect>0.08&&aspect<0.85)b={mid:(left+right)/2,last:last,tall:tall,ratio:ratio,aspect:aspect};
      }
    }catch(e){}
    if(alphaCache.size>=100)alphaCache.delete(alphaCache.keys().next().value);
    alphaCache.set(src,b);return b;
  }
  function clearNormalized(entry){
    var art=entry.art;
    if(!art||!art.classList.contains('ms-cast-normalized'))return;
    art.classList.remove('ms-cast-normalized');
    ['width','height','left','top'].forEach(function(k){art.style.removeProperty(k);});
  }
  function paintScale(state){
    if(state.host.hidden || !state.host.clientHeight)return;
    var rows=new Map(), placements=[];
    state.items.forEach(function(entry){
      if(!entry.bounds||!entry.art){clearNormalized(entry);return;}
      var width=entry.body.clientWidth,height=entry.body.clientHeight;
      if(width<5||height<5){clearNormalized(entry);return;}
      var depth=Math.max(0.76,1-entry.row*.075);
      var target=Math.min((height-2)*depth,(width-4)/entry.bounds.aspect);
      if(target<3){clearNormalized(entry);return;}
      rows.set(entry.row,Math.min(rows.get(entry.row)||Infinity,target));
      placements.push({entry:entry,width:width,height:height});
    });
    placements.forEach(function(p){
      var e=p.entry,a=e.art,b=e.bounds,H=rows.get(e.row)/b.tall,W=H*b.ratio;
      var px=function(n){return Math.round(n*100)/100+'px';};
      a.style.width=px(W);a.style.height=px(H);
      a.style.left=px(p.width/2-W*b.mid);a.style.top=px(p.height-1-H*b.last);
      a.classList.add('ms-cast-normalized');
    });
  }
  function measureSoon(state){
    if(!state||state.frame)return;
    state.frame=w.requestAnimationFrame(function(){state.frame=0;paintScale(state);});
  }
  var lanes = [24, 75, 91, 8];
  function seats(count) {
    var out=[];
    // Assign the front row first; leave a fixed central opening on every row.
    for(var i=0;i<count;i++) out.push({row:Math.floor(i/lanes.length),x:lanes[i%lanes.length]});
    return out;
  }
  function el(tag,cls,txt){
    var n=document.createElement(tag);n.className=cls||'';if(txt!=null)n.textContent=txt;return n;
  }
  function roleLabel(k){return ({owner:'대표',sec:'비서',adv:'고문',crew:'팀원'})[k]||'참석';}
  function setBounds(stage,host){
    var floor=stage.querySelector('.ms-dock'),nav=stage.querySelector('.ms-top');
    if(floor&&floor.offsetHeight) host.style.setProperty('--cast-dock',floor.offsetHeight+'px');
    if(nav&&nav.offsetHeight) host.style.setProperty('--cast-top',(nav.offsetTop+nav.offsetHeight+6)+'px');
  }
  function ensure(stage) {
    var state=states.get(stage);
    if(state)return state;
    var host=el('div','ms-cast');host.hidden=true;host.setAttribute('aria-label','현재 회의실 참석자');
    stage.appendChild(host);
    state={host:host,items:new Map()};
    states.set(stage,state);
    if(typeof ResizeObserver==='function'){
      var bounds=new ResizeObserver(function(){if(!host.hidden){setBounds(stage,host);measureSoon(state);}});
      bounds.observe(stage);bounds.observe(host);var nav=stage.querySelector('.ms-top'),dock=stage.querySelector('.ms-dock');
      if(nav)bounds.observe(nav);if(dock)bounds.observe(dock);
      state.observer=bounds;
    }else w.addEventListener('resize',function(){if(!host.hidden){setBounds(stage,host);measureSoon(state);}});
    return state;
  }
  function paintImage(state,entry,p){
    var sig=JSON.stringify([p.src||'',p.fallback||[],p.name,p.wear||'']);
    if(sig===entry.imageSig)return;
    entry.imageSig=sig;entry.art=null;entry.bounds=null;entry.body.replaceChildren();
    var fallback=el('span','ms-cast-empty',String(p.name||'?').trim().slice(0,1)||'?');
    fallback.hidden=!!p.src;
    if(p.src){
      var image=el('img','ms-cast-art');image.alt='';image.decoding='async';
      var sources=Array.isArray(p.fallback)?p.fallback.slice():[];
      var art=el('span','ms-cast-dressed');
      art.append(image); entry.art=art;
      if(p.wear){var accessories=el('span','ms-cast-accessory');accessories.innerHTML=p.wear;art.append(accessories);}
      image.onload=function(){
        if(entry.imageSig!==sig)return;
        entry.bounds=silhouette(image);measureSoon(state);
      };
      image.onerror=function(){
        if(entry.imageSig!==sig)return;
        entry.bounds=null;clearNormalized(entry);
        if(sources.length){image.src=sources.shift();return;}
        art.hidden=true;fallback.hidden=false;measureSoon(state);
      };
      image.src=p.src;entry.body.append(art);
      if(image.complete&&image.naturalWidth)image.onload();
    }
    entry.body.append(fallback);
  }
  function paint(stage,people,active) {
    if(!stage || !Array.isArray(people))return false;
    var st=ensure(stage),host=st.host;
    if(!people.length){host.hidden=true;stage.classList.remove('ms-cast-on');return false;}
    var roster=[],seen=new Set();
    people.forEach(function(p){if(p&&p.key&&!seen.has(p.key)){seen.add(p.key);roster.push(p);}});
    if(!roster.length){host.hidden=true;stage.classList.remove('ms-cast-on');return false;}
    st.items.forEach(function(value,key){if(!seen.has(key)){value.node.remove();st.items.delete(key);}});
    var slots=seats(roster.length),rows=Math.ceil(roster.length/lanes.length);
    host.style.setProperty('--cast-rows',rows);host.dataset.count=roster.length;
    roster.forEach(function(p,i){
      var pos=slots[i],v=st.items.get(p.key);
      if(!v){
        var n=el('div','ms-cast-person'),body=el('div','ms-cast-body'),tag=el('div','ms-cast-tag'),name=el('b',''),kind=el('i','');
        n.dataset.castKey=p.key;tag.append(name,kind);n.append(body,tag);host.append(n);
        v={node:n,body:body,tag:tag,name:name,kind:kind,imageSig:''};st.items.set(p.key,v);
      }
      v.node.style.setProperty('--cast-x',pos.x+'%');v.node.style.setProperty('--cast-row',pos.row);
      v.node.style.setProperty('--cast-depth',Math.max(0.76,1-pos.row*0.075));
      v.node.classList.toggle('ms-cast-speaking',p.key===active);
      v.node.dataset.kind=p.kind;
      var role=p.shortRole||roleLabel(p.kind);
      if(v.name.textContent!==p.name)v.name.textContent=p.name;
      if(v.kind.textContent!==role)v.kind.textContent=role;
      v.tag.title=p.name+' · '+role;
      v.row=pos.row;paintImage(st,v,p);
    });
    stage.classList.add('ms-cast-on');host.hidden=false;setBounds(stage,host);measureSoon(st);
    return true;
  }
  var selected=Object.create(null);
  function crewRep(key,people) {
    if (!Array.isArray(people) || !people.length) { delete selected[key]; return null; }
    var keep = people.find(function(p){return String(p.id)===selected[key];});
    if (keep) return keep;
    var chosen=people[Math.floor(Math.random()*people.length)];
    selected[key]=String(chosen.id);return chosen;
  }
  function reset() { selected=Object.create(null); }
  w.hqMeetCast={paint:paint,crewRep:crewRep,reset:reset};
}(window));
