(()=>{
  const form=document.getElementById('agreementForm'),canvas=document.getElementById('signaturePad');
  const doc=document.getElementById('agreementDocument');
  const SOURCE_HEADINGS=new Set(['Fees for Resources','WHO ARE WE?','Subjects we offer tutoring in:','Online Tutoring Option:','Tutoring preferences','(Please Tick)','I agree to the following terms and conditions stipulated below:','Many thanks','Kind regards']);
  function renderAgreement(text){
    if(!doc)return;
    doc.replaceChildren();
    const blocks=String(text||'').split(/\n\n+/);
    for(const block of blocks){
      const lines=block.split(/\n/).map(x=>x.trim()).filter(Boolean);
      for(const line of lines){
        if(line.startsWith('● ')){
          const el=document.createElement('div');el.className='agreement-source-bullet';el.textContent=line.slice(2);doc.append(el);continue;
        }
        const isHeading=SOURCE_HEADINGS.has(line)||/^(?:1\. Scheduling of Lessons:|2\. Tutor Responsibilities:|3\. Student\/Parent responsibilities:|4\. Payment Information:)$/.test(line);
        const el=document.createElement(isHeading?'h3':'p');
        el.className=isHeading?'agreement-source-heading':'agreement-source-line';el.textContent=line;doc.append(el);
      }
    }
    const note=document.createElement('div');note.className='source-verbatim-note';note.textContent='Agreement wording reproduced verbatim from the published Target Tutors 2026 agreement. Electronic completion details are recorded separately.';doc.append(note);
  }
  fetch('/api/public/agreement-template',{headers:{accept:'application/json'}}).then(r=>r.json()).then(data=>renderAgreement(data.sourceText)).catch(()=>{if(doc)doc.textContent='Unable to load the agreement wording. Please refresh before signing.';});
  if(!form||!canvas)return;
  // Prefill from a just-completed student application without placing private data in the URL.
  try{
    const raw=sessionStorage.getItem('targetTutorsAgreementPrefill');
    if(raw){const p=JSON.parse(raw);const set=(name,val)=>{const el=form.elements.namedItem(name);if(el&&val!=null&&!el.value)el.value=Array.isArray(val)?val.join(', '):val;};set('parentName',p.parentName);set('parentSurname',p.parentSurname);set('email',p.email);set('cellNumber',p.cellNumber);set('childName',p.childName);set('childSurname',p.childSurname);set('school',p.school);set('grade',p.grade);set('packageName',p.packageName);set('subjects',p.subjects);if(Array.isArray(p.tutoringPreferences))for(const pref of p.tutoringPreferences){const cb=[...form.querySelectorAll('input[name=pref]')].find(x=>x.value===pref);if(cb)cb.checked=true;}}
  }catch{}
  const ctx=canvas.getContext('2d');ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=2.3;ctx.strokeStyle='#2b2224';let drawing=false,current=null,strokes=[];
  const pos=e=>{const r=canvas.getBoundingClientRect(),p=e.touches?e.touches[0]:e;return{x:(p.clientX-r.left)*(canvas.width/r.width),y:(p.clientY-r.top)*(canvas.height/r.height)}};
  const start=e=>{e.preventDefault();drawing=true;current=[pos(e)];strokes.push(current);ctx.beginPath();ctx.moveTo(current[0].x,current[0].y)};
  const move=e=>{if(!drawing)return;e.preventDefault();const p=pos(e);current.push(p);ctx.lineTo(p.x,p.y);ctx.stroke()};
  const end=e=>{if(!drawing)return;e?.preventDefault?.();drawing=false;current=null};
  canvas.addEventListener('pointerdown',start);canvas.addEventListener('pointermove',move);window.addEventListener('pointerup',end);
  document.getElementById('clearSignature').addEventListener('click',()=>{strokes=[];ctx.clearRect(0,0,canvas.width,canvas.height)});
  const msg=document.getElementById('agreementMessage'),btn=document.getElementById('signButton');
  form.addEventListener('submit',async e=>{
    e.preventDefault();msg.className='form-message';msg.textContent='';if(!form.reportValidity())return;
    const fd=new FormData(form),prefs=[...form.querySelectorAll('input[name=pref]:checked')].map(x=>x.value);
    const payload={parentName:fd.get('parentName'),parentSurname:fd.get('parentSurname'),email:fd.get('email'),cellNumber:fd.get('cellNumber'),childName:fd.get('childName'),childSurname:fd.get('childSurname'),school:fd.get('school'),grade:fd.get('grade'),packageName:fd.get('packageName'),subjects:fd.get('subjects'),resourceOption:fd.get('resourceOption'),tutoringPreferences:prefs,typedName:fd.get('typedName'),accepted:fd.get('accepted')==='on',website:fd.get('website'),signature:{width:canvas.width,height:canvas.height,strokes}};
    btn.disabled=true;btn.textContent='Creating signed agreement...';
    try{
      const res=await fetch('/api/public/agreements/sign',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}),data=await res.json();if(!res.ok)throw new Error(data.error||'Unable to sign agreement');
      msg.className='form-message success';msg.innerHTML=`<strong>Agreement signed successfully.</strong><br>Your flattened signed PDF has been created${data.emailStatus==='sent'?' and emailed to you and Target Tutors administration':''}.<br><a class="download-link" href="${data.downloadUrl}">Download signed PDF</a>`;
      document.getElementById('agreementStatus').textContent='Signed';sessionStorage.removeItem('targetTutorsAgreementPrefill');form.querySelectorAll('input,select,button').forEach(x=>{if(x.id!=='clearSignature')x.disabled=true});window.scrollTo({top:document.querySelector('.agreement-form-card').offsetTop-30,behavior:'smooth'});
    }catch(err){msg.className='form-message error';msg.textContent=String(err.message||err);btn.disabled=false;btn.textContent='Sign and submit agreement';}
  });
})();
