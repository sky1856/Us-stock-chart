/* Stable full-room cast for the private meeting stage, independent of speech order. */
(function (w) {
  'use strict';
  var states = new WeakMap();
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
      var bounds=new ResizeObserver(function(){if(!host.hidden)setBounds(stage,host);});
      bounds.observe(stage);var nav=stage.querySelector('.ms-top'),dock=stage.querySelector('.ms-dock');
      if(nav)bounds.observe(nav);if(dock)bounds.observe(dock);
      state.observer=bounds;
    }
    return state;
  }
  function paintImage(entry,p){
    var sig=JSON.stringify([p.src||'',p.fallback||[],p.name,p.wear||'']);
    if(sig===entry.imageSig)return;
    entry.imageSig=sig;entry.body.replaceChildren();
    var fallback=el('span','ms-cast-empty',String(p.name||'?').trim().slice(0,1)||'?');
    fallback.hidden=!!p.src;
    if(p.src){
      var image=el('img','ms-cast-art');image.alt='';image.decoding='async';
      var sources=Array.isArray(p.fallback)?p.fallback.slice():[];
      var art=el('span','ms-cast-dressed');
      art.append(image);
      if(p.wear){var accessories=el('span','ms-cast-accessory');accessories.innerHTML=p.wear;art.append(accessories);}
      image.onerror=function(){
        if(entry.imageSig!==sig)return;
        if(sources.length){image.src=sources.shift();return;}
        art.hidden=true;fallback.hidden=false;
      };
      image.src=p.src;entry.body.append(art);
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
      paintImage(v,p);
    });
    stage.classList.add('ms-cast-on');host.hidden=false;setBounds(stage,host);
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
