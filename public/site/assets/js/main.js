const menuBtn=document.querySelector('.menu-btn');
const nav=document.querySelector('.main-nav');
const siteHeader=document.querySelector('.site-header');

let revealSiteHeader=()=>{};
let scheduleSiteHeaderHide=()=>{};

if(siteHeader){
  const TOP_REVEAL_ZONE=36;
  const TOP_LOCK=56;
  const MIN_SCROLL_DELTA=5;
  const POINTER_HIDE_DELAY=700;
  let lastScrollY=Math.max(window.scrollY||0,0);
  let lastDirection='up';
  let headerVisible=true;
  let scrollTicking=false;
  let pointerHideTimer=null;

  const menuIsOpen=()=>Boolean(nav&&nav.classList.contains('open'));
  const clearPointerHide=()=>{
    if(pointerHideTimer!==null){
      window.clearTimeout(pointerHideTimer);
      pointerHideTimer=null;
    }
  };
  const setHeaderVisible=visible=>{
    if(headerVisible===visible)return;
    headerVisible=visible;
    siteHeader.classList.toggle('is-auto-hidden',!visible);
    siteHeader.dataset.visibility=visible?'visible':'hidden';
  };

  revealSiteHeader=()=>{
    clearPointerHide();
    setHeaderVisible(true);
  };

  scheduleSiteHeaderHide=()=>{
    clearPointerHide();
    if(lastDirection!=='down'||window.scrollY<=TOP_LOCK||menuIsOpen())return;
    pointerHideTimer=window.setTimeout(()=>{
      const focused=siteHeader.matches(':focus-within');
      const hovered=siteHeader.matches(':hover');
      if(!focused&&!hovered&&!menuIsOpen())setHeaderVisible(false);
    },POINTER_HIDE_DELAY);
  };

  const updateHeaderFromScroll=()=>{
    const currentY=Math.max(window.scrollY||0,0);
    const delta=currentY-lastScrollY;

    if(currentY<=TOP_LOCK){
      lastDirection='up';
      revealSiteHeader();
    }else if(menuIsOpen()||siteHeader.matches(':focus-within')){
      revealSiteHeader();
    }else if(Math.abs(delta)>=MIN_SCROLL_DELTA){
      if(delta>0){
        lastDirection='down';
        clearPointerHide();
        const hideThreshold=Math.max(96,Math.round(siteHeader.offsetHeight*.65));
        if(currentY>hideThreshold)setHeaderVisible(false);
      }else{
        lastDirection='up';
        revealSiteHeader();
      }
    }

    lastScrollY=currentY;
    scrollTicking=false;
  };

  window.addEventListener('scroll',()=>{
    if(scrollTicking)return;
    scrollTicking=true;
    window.requestAnimationFrame(updateHeaderFromScroll);
  },{passive:true});

  document.addEventListener('mousemove',event=>{
    if(event.clientY<=TOP_REVEAL_ZONE){
      revealSiteHeader();
      return;
    }
    if(headerVisible&&lastDirection==='down'&&window.scrollY>TOP_LOCK){
      const headerBottom=siteHeader.getBoundingClientRect().bottom;
      if(event.clientY>headerBottom+28)scheduleSiteHeaderHide();
    }
  },{passive:true});

  siteHeader.addEventListener('mouseenter',revealSiteHeader);
  siteHeader.addEventListener('mouseleave',scheduleSiteHeaderHide);
  siteHeader.addEventListener('focusin',revealSiteHeader);
  siteHeader.addEventListener('focusout',()=>window.setTimeout(scheduleSiteHeaderHide,0));
  window.addEventListener('pageshow',()=>{
    lastScrollY=Math.max(window.scrollY||0,0);
    if(lastScrollY<=TOP_LOCK)revealSiteHeader();
  });

  siteHeader.dataset.visibility='visible';
}

if(menuBtn&&nav){
  const closeMenu=()=>{
    nav.classList.remove('open');
    menuBtn.setAttribute('aria-expanded','false');
  };
  menuBtn.addEventListener('click',()=>{
    const open=nav.classList.toggle('open');
    menuBtn.setAttribute('aria-expanded',String(open));
    if(open)revealSiteHeader();
    else scheduleSiteHeaderHide();
  });
  document.querySelectorAll('.main-nav a').forEach(a=>a.addEventListener('click',closeMenu));
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){
      closeMenu();
      revealSiteHeader();
    }
  });
  window.addEventListener('resize',()=>{
    if(innerWidth>1120)closeMenu();
    revealSiteHeader();
  });
}

function formToObject(form){
  const fd=new FormData(form), out={};
  for(const [key,value] of fd.entries()){
    const cleanKey=key.endsWith('[]')?key.slice(0,-2):key;
    if(Object.prototype.hasOwnProperty.call(out,cleanKey)){
      if(!Array.isArray(out[cleanKey]))out[cleanKey]=[out[cleanKey]];
      out[cleanKey].push(value);
    }else out[cleanKey]=key.endsWith('[]')?[value]:value;
  }
  form.querySelectorAll('select[data-other-select]').forEach(select=>{
    if(select.value==='__other__'){
      const manual=form.querySelector(`[data-other-for="${CSS.escape(select.name)}"]`);
      out[select.name]=manual?.value?.trim()||'Other';
    }
  });
  return out;
}

document.querySelectorAll('form[data-ajax]').forEach(form=>{
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const status=form.querySelector('.form-status');
    const btn=form.querySelector('button[type=submit]');
    if(status){status.className='form-status';status.textContent='Sending...';}
    if(btn)btn.disabled=true;
    try{
      const res=await fetch(form.action,{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify(formToObject(form))});
      const data=await res.json();
      if(!res.ok)throw new Error(data.error||'Request failed');
      if(form.action.endsWith('/api/student-application')){
        const submitted=formToObject(form);
        try{sessionStorage.setItem('targetTutorsAgreementPrefill',JSON.stringify({parentName:submitted.parent_name,parentSurname:submitted.parent_surname,email:submitted.parent_email,cellNumber:submitted.parent_cell||submitted.parent_contact,childName:submitted.student_name,childSurname:submitted.student_surname,school:submitted.current_school,grade:submitted.current_grade,packageName:submitted.package_required,subjects:Array.isArray(submitted.subjects)?submitted.subjects.join(', '):submitted.subjects,tutoringPreferences:[submitted.mode_tuition,submitted.location].filter(Boolean)}));}catch{}
        if(status){status.className='form-status status-success agreement-next-step';status.innerHTML='<strong>Student application received.</strong><br>The next step is to read and sign the 2026 Parent and Student Agreement.<br><a class="btn btn-primary" href="/agreement.html" style="margin-top:10px">Continue to agreement</a>';status.scrollIntoView({behavior:'smooth',block:'center'});}
      }else if(status){status.className='form-status status-success';status.textContent=data.message||'Submitted successfully.';}
      form.reset();
    }catch(err){
      if(status){status.className='form-status status-error';status.textContent=err.message||'Request failed.';}
    }finally{if(btn)btn.disabled=false;}
  });
});

// Manual fallback for dropdowns
function syncManualDropdown(select){
  const field=select.name;
  const manual=document.querySelector(`[data-other-for="${CSS.escape(field)}"]`);
  if(!manual)return;
  const show=select.value==='__other__';
  manual.hidden=!show;
  manual.required=show&&select.required;
  if(show)manual.setAttribute('aria-label',`Manual entry for ${field.replaceAll('_',' ')}`);
  else manual.value='';
}
document.querySelectorAll('select[data-other-select]').forEach(select=>{
  syncManualDropdown(select);
  select.addEventListener('change',()=>syncManualDropdown(select));
});
document.querySelectorAll('form[data-ajax]').forEach(form=>form.addEventListener('reset',()=>{
  setTimeout(()=>form.querySelectorAll('select[data-other-select]').forEach(syncManualDropdown),0);
}));

// v6.0.16: accessible, dependency-free replacement for the legacy Nivo slideshow.
document.querySelectorAll('[data-hero-slider]').forEach(slider=>{
  const slides=[...slider.querySelectorAll('.hero-slide')];
  const dots=[...slider.querySelectorAll('[data-slide-to]')];
  const prev=slider.querySelector('[data-slide-prev]');
  const next=slider.querySelector('[data-slide-next]');
  const pause=slider.querySelector('[data-slide-pause]');
  const status=slider.querySelector('[data-slide-status]');
  if(slides.length<2)return;

  const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
  const intervalMs=5200;
  let current=0;
  let timer=null;
  let manuallyPaused=false;
  let interactionPaused=false;

  const render=(index,announce=false)=>{
    current=(index+slides.length)%slides.length;
    slides.forEach((slide,i)=>slide.classList.toggle('is-active',i===current));
    dots.forEach((dot,i)=>{
      const active=i===current;
      dot.classList.toggle('is-active',active);
      if(active)dot.setAttribute('aria-current','true'); else dot.removeAttribute('aria-current');
    });
    if(status){
      status.textContent=`Image ${current+1} of ${slides.length}`;
      if(!announce)status.setAttribute('aria-live','off');
      else{
        status.setAttribute('aria-live','polite');
        window.setTimeout(()=>status.setAttribute('aria-live','off'),700);
      }
    }
  };

  const stop=()=>{if(timer!==null){window.clearInterval(timer);timer=null;}};
  const start=()=>{
    stop();
    if(reducedMotion||manuallyPaused||interactionPaused||document.hidden)return;
    timer=window.setInterval(()=>render(current+1),intervalMs);
  };
  const go=(index)=>{render(index,true);start();};

  prev?.addEventListener('click',()=>go(current-1));
  next?.addEventListener('click',()=>go(current+1));
  dots.forEach(dot=>dot.addEventListener('click',()=>go(Number(dot.dataset.slideTo)||0)));
  pause?.addEventListener('click',()=>{
    manuallyPaused=!manuallyPaused;
    pause.setAttribute('aria-pressed',String(manuallyPaused));
    pause.setAttribute('aria-label',manuallyPaused?'Resume slideshow':'Pause slideshow');
    pause.textContent=manuallyPaused?'Play':'Pause';
    start();
  });

  slider.addEventListener('mouseenter',()=>{interactionPaused=true;stop();});
  slider.addEventListener('mouseleave',()=>{interactionPaused=false;start();});
  slider.addEventListener('focusin',()=>{interactionPaused=true;stop();});
  slider.addEventListener('focusout',()=>window.setTimeout(()=>{
    if(!slider.contains(document.activeElement)){interactionPaused=false;start();}
  },0));
  slider.addEventListener('keydown',event=>{
    if(event.key==='ArrowLeft'){event.preventDefault();go(current-1);}
    else if(event.key==='ArrowRight'){event.preventDefault();go(current+1);}
  });
  document.addEventListener('visibilitychange',start);

  render(0);
  start();
});
