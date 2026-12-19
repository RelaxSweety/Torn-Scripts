import {validate} from './schema.js'

const repo='RelaxSweety/Torn-Scripts'

// Both the Worker and the anonymous browser recovery path pin data to one commit.
export async function published(read,previous) {
  const [head]=await read('https://api.github.com/repos/'+repo+
    '/commits?sha=main&path=Christmas-Town%2Fdata%2Fmap.json&per_page=1&check='+Date.now())
  const sha=head.sha
  if(typeof sha!=='string' || !/^[a-f0-9]{40}$/.test(sha)) throw Error('Invalid revision')
  if(previous?.sha===sha) return previous
  const base='https://raw.githubusercontent.com/'+repo+'/'+sha+'/Christmas-Town/'
  const updated=new Date(head.commit.committer.date).toISOString()
  const map=validate(await read(base+'data/map.json'))
  return {sha,updated,base,map}
}
