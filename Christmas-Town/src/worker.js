import snapshot from '../data/map.json' with {type:'json'}
import {validate} from '../public/schema.js'

const headers = {
  'Cache-Control':'no-store, no-cache, must-revalidate, max-age=0',
  'CDN-Cache-Control':'no-store',
  'Cloudflare-CDN-Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'self'; img-src 'self' https://raw.githubusercontent.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
}
const repo='RelaxSweety/Torn-Scripts'
let pending, last, retry=0

async function upstream(url,token) {
  const h={'User-Agent':'christmas-town-map','Cache-Control':'no-cache'}
  if(token) h.Authorization='Bearer '+token
  const res=await fetch(url,{headers:h,cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(4500)})
  if(!res.ok || (url.startsWith('https://api.github.com') && Number(res.headers.get('age'))>0)) {
    const wait=Number(res.headers.get('retry-after')) || 5
    retry=Date.now()+Math.min(300,wait)*1000
    if(res.headers.get('x-ratelimit-remaining')==='0')
      retry=Math.max(retry,Number(res.headers.get('x-ratelimit-reset'))*1000)
    throw Error('Upstream '+new URL(url).hostname+' HTTP '+res.status)
  }
  return res.json()
}

async function current(env) {
  if(Date.now()<retry) throw Error('Cooling down')
  const [head]=await upstream('https://api.github.com/repos/'+repo+
    '/commits?sha=main&path=Christmas-Town%2Fdata%2Fmap.json&per_page=1&check='+Date.now(),env.GITHUB_READ_TOKEN)
  const sha=head.sha
  if(!/^[a-f0-9]{40}$/.test(sha)) throw Error('Invalid revision')
  if(last?.sha===sha) return last
  const base='https://raw.githubusercontent.com/'+repo+'/'+sha+'/Christmas-Town/'
  const updated=new Date(head.commit.committer.date).toISOString()
  const map=validate(await upstream(base+'data/map.json'))
  return last={sha,updated,base,map}
}

export default {
  async fetch(request,env) {
    const path=new URL(request.url).pathname
    if(request.method!=='GET') return new Response(null,{status:405,headers})
    // Independent of GitHub availability and the refresh quota. Never a live revision.
    if(path==='/snapshot.json') return Response.json(snapshot,{headers})
    if(path!=='/map.json' && path!=='/revision') {
      const r=await env.STATIC.fetch(request)
      const out=new Response(r.body,r)
      for(const [k,v] of Object.entries(headers)) out.headers.set(k,v)
      return out
    }
    try {
      if(env.REFRESH_LIMIT && !(await env.REFRESH_LIMIT.limit({key:request.headers.get("CF-Connecting-IP") || "local"})).success)
        return Response.json({error:"Refresh limit reached"},{status:429,headers})
      pending ??= current(env).finally(()=>{pending=null})
      const {map,...revision}=await pending
      return Response.json(path==='/revision'?revision:{...revision,map},{headers})
    } catch (error) {
      console.warn('Map refresh failed',/^Upstream [a-z.]+ HTTP [0-9]{3}$/.test(error.message) ? error.message : error.name)
      retry=Math.max(retry,Date.now()+3000)
      return Response.json({error:'Cannot confirm the latest map.'},{status:503,headers})
    }
  }
}
