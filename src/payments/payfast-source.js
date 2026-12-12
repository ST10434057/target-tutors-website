import dns from 'node:dns/promises';
import net from 'node:net';

const HOSTS=['www.payfast.co.za','sandbox.payfast.co.za','w1w.payfast.co.za','w2w.payfast.co.za'];
const normalize=ip=>String(ip||'').replace(/^::ffff:/,'').toLowerCase();
export class PayFastSourceVerifier {
  constructor({ttlMs=15*60*1000,resolver=dns}={}){this.ttlMs=ttlMs;this.resolver=resolver;this.cached=null;this.expires=0;}
  async addresses(now=Date.now()){
    if(this.cached&&now<this.expires)return this.cached;
    const set=new Set();
    for(const host of HOSTS){
      for(const fn of ['resolve4','resolve6']){try{for(const ip of await this.resolver[fn](host))if(net.isIP(ip))set.add(normalize(ip));}catch{}}
    }
    if(!set.size)throw new Error('payfast_dns_resolution_failed');
    this.cached=set;this.expires=now+this.ttlMs;return set;
  }
  async isTrusted(ip,now=Date.now()){if(!net.isIP(normalize(ip)))return false;return (await this.addresses(now)).has(normalize(ip));}
}
export { HOSTS as PAYFAST_SOURCE_HOSTS };
