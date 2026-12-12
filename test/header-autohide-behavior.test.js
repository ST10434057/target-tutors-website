import test from 'node:test';
import assert from 'node:assert/strict';

class FakeClassList{
  constructor(){this.values=new Set();}
  contains(name){return this.values.has(name);}
  add(name){this.values.add(name);}
  remove(name){this.values.delete(name);}
  toggle(name,force){
    const next=force===undefined?!this.values.has(name):Boolean(force);
    if(next)this.values.add(name);else this.values.delete(name);
    return next;
  }
}
class FakeElement{
  constructor({height=146}={}){this.classList=new FakeClassList();this.dataset={};this.events=new Map();this.attrs=new Map();this.offsetHeight=height;this.hovered=false;this.focused=false;}
  addEventListener(type,fn){if(!this.events.has(type))this.events.set(type,[]);this.events.get(type).push(fn);}
  dispatch(type,event={}){for(const fn of this.events.get(type)||[])fn(event);}
  setAttribute(k,v){this.attrs.set(k,String(v));}
  matches(selector){if(selector===':hover')return this.hovered;if(selector===':focus-within')return this.focused;return false;}
  getBoundingClientRect(){return{bottom:this.classList.contains('is-auto-hidden')?-8:this.offsetHeight};}
}
function eventTarget(){
  const events=new Map();
  return{
    events,
    addEventListener(type,fn){if(!events.has(type))events.set(type,[]);events.get(type).push(fn);},
    dispatch(type,event={}){for(const fn of events.get(type)||[])fn(event);}
  };
}

test('TS005 header hides down, reveals up, and reveals at the top mouse edge',async()=>{
  const header=new FakeElement({height:146});
  const menu=new FakeElement({height:44});
  const nav=new FakeElement({height:58});
  const docEvents=eventTarget();
  const winEvents=eventTarget();

  const old={window:globalThis.window,document:globalThis.document,innerWidth:globalThis.innerWidth};
  globalThis.window={
    ...winEvents,
    scrollY:0,
    requestAnimationFrame(fn){fn();return 1;},
    setTimeout,
    clearTimeout
  };
  globalThis.document={
    ...docEvents,
    querySelector(sel){if(sel==='.menu-btn')return menu;if(sel==='.main-nav')return nav;if(sel==='.site-header')return header;return null;},
    querySelectorAll(){return[];}
  };
  globalThis.innerWidth=1280;

  try{
    await import(`../public/site/assets/js/main.js?behavior-test=${Date.now()}`);
    assert.equal(header.dataset.visibility,'visible');

    window.scrollY=220;
    winEvents.dispatch('scroll');
    assert.equal(header.classList.contains('is-auto-hidden'),true,'scrolling down should hide the header');

    window.scrollY=180;
    winEvents.dispatch('scroll');
    assert.equal(header.classList.contains('is-auto-hidden'),false,'scrolling up should reveal the header');

    window.scrollY=260;
    winEvents.dispatch('scroll');
    assert.equal(header.classList.contains('is-auto-hidden'),true);
    docEvents.dispatch('mousemove',{clientY:8});
    assert.equal(header.classList.contains('is-auto-hidden'),false,'moving the mouse to the top edge should reveal the header');

    window.scrollY=300;
    winEvents.dispatch('scroll');
    assert.equal(header.classList.contains('is-auto-hidden'),true);
    menu.dispatch('click');
    assert.equal(nav.classList.contains('open'),true);
    assert.equal(header.classList.contains('is-auto-hidden'),false,'opening mobile navigation must force the header visible');
  }finally{
    globalThis.window=old.window;
    globalThis.document=old.document;
    globalThis.innerWidth=old.innerWidth;
  }
});
