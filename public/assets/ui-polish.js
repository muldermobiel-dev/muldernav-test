/* Keep map controls outside content panels and reserve space for changing HUD text. */
(() => {
  'use strict';
  const body=document.body,root=document.documentElement,$=id=>document.getElementById(id);
  let queued=false;
  const visible=node=>{if(!node||node.hidden)return false;const style=getComputedStyle(node);return style.display!=='none'&&style.visibility!=='hidden'&&Number(style.opacity)>.01&&node.getBoundingClientRect().height>0;};
  const toggle=(name,on)=>{if(body.classList.contains(name)!==!!on)body.classList.toggle(name,!!on);};
  const variable=(name,value)=>root.style.setProperty(name,Math.round(value)+'px');
  function decorateDialogs(){
    for(const dialog of document.querySelectorAll('dialog:not(#mobilityWorkspace):not(#quickReportDialog)')){
      if(dialog.querySelector(':scope > .ui-modal-header'))continue;
      const header=document.createElement('div');header.className='ui-modal-header';
      const heading=dialog.querySelector(':scope > h2');
      const button=document.createElement('button');button.type='button';button.className='ui-modal-close';button.innerHTML=uiIcon('close',20);button.setAttribute('aria-label','Venster sluiten');button.title='Venster sluiten';button.onclick=()=>dialog.close();
      if(heading)header.append(heading);header.append(button);dialog.prepend(header);
    }
  }
  function decorateRoute(){
    const panel=$('routepreview');
    if(!panel||panel.querySelector('.ui-route-content'))return;
    const heading=panel.querySelector('.route-heading'),actions=panel.querySelector('.route-actions');
    if(!heading||!actions)return;
    const content=document.createElement('div');content.className='ui-route-content';
    for(const node of [...panel.children])if(node!==heading&&node!==actions&&!node.classList.contains('route-footnote'))content.append(node);
    heading.after(content);
  }
  function layout(){
    queued=false;decorateDialogs();decorateRoute();const nav=body.classList.contains('navview'),modal=!!document.querySelector('dialog[open]'),phone=innerWidth<600,landscape=innerWidth>innerHeight&&innerHeight<=600;
    const tools=$('mapTools'),report=$('quickRoadReport');
    toggle('ui-dialog-open',modal);toggle('ui-landscape',landscape);
    if(report&&tools&&report.parentElement!==(nav?body:tools))(nav?body:tools).append(report);
    variable('--ui-vh',window.visualViewport?.height||innerHeight);
    if(nav){
      const hud=$('navhud'),lanes=$('lanebar'),stats=$('tripstats'),status=$('routeTrafficStatus');
      if(hud){const top=hud.getBoundingClientRect().bottom+10;variable('--ui-lanes-top',top);variable('--ui-source-top',visible(lanes)?lanes.getBoundingClientRect().bottom+10:top);}
      if(!landscape&&visible(stats)){
        const bottom=innerHeight-stats.getBoundingClientRect().top+9;variable('--ui-route-status-bottom',bottom);
        variable('--ui-cockpit-bottom',bottom+(visible(status)?status.getBoundingClientRect().height+10:0));
      }
    }else if(phone&&!landscape&&tools){
      const panel=[$('routepreview'),$('placepanel'),$('routeLoading'),$('journeyhub')].filter(visible).sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top)[0];
      variable('--ui-map-tools-bottom',panel?innerHeight-panel.getBoundingClientRect().top+12:96);
    }
  }
  function schedule(){if(!queued){queued=true;requestAnimationFrame(layout);}}
  const sizes=new ResizeObserver(schedule);
  for(const id of ['journeyhub','routepreview','placepanel','routeLoading','mobileNav','navhud','lanebar','tripstats','routeTrafficStatus','mapTools'])if($(id))sizes.observe($(id));
  new MutationObserver(schedule).observe(body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden','open']});
  addEventListener('resize',schedule);window.visualViewport?.addEventListener('resize',schedule);
  document.addEventListener('close',schedule,true);document.addEventListener('cancel',schedule,true);
  document.addEventListener('transitionend',schedule,true);
  document.addEventListener('animationend',schedule,true);
  schedule();
})();
