import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import patterns from '../src/terrain.json' with {type:'json'}
import {derive} from '../src/automatic.js'

test('mapper and public terrain rules agree',()=>{
  const js=readFileSync('userscripts/render-probe.user.js','utf8')
  assert.deepEqual(JSON.parse(js.split('const terrainPatterns=')[1].split('function pattern')[0]),patterns)
})
test('hold islands, mismatched graphics and conflicts, preserve manual decisions',()=>{
  const map={tiles:[[1,0,'corridor',null,0,true,[],'verified'],[2,0,'unknown',null,0,null,[],'conflict']]}
  const path=x=>({x,y:0,width:1,height:1,fingerprint:'img-112788dcfdd22082',kind:'Unclassified'})
  const step=x=>({...path(x),fingerprint:'',kind:'Step'})
  const wall={...path(4),height:2,fingerprint:'img-5d4f43d3307082fe',kind:'Wall'}
  const rows=[step(2),path(2),wall,step(3),{...path(3),width:2},{...path(3),fingerprint:'img-0000000000000000'}]
  assert.deepEqual(derive(map,rows),[])
  rows.push(path(3))
  assert.deepEqual(derive(map,rows),[[3,0,'corridor',null,0,true,[],'verified'],
    [4,-1,'wall',null,0,null,[],'preliminary'],[4,0,'wall',null,0,null,[],'preliminary']])
  assert.deepEqual(derive(map,rows),derive(map,rows.slice().reverse()))
  assert.deepEqual(derive(map,[...rows,path(4)]).map(t=>t[0]),[3])
})

import {visibleLayers} from '../src/cloud.js'

test('passageways persist while recent highlights expire without uploads',()=>{
  const map={tiles:[[334,409,'corridor',null,0,null,[],'preliminary']]}
  const floor={x:333,y:409,width:1,height:1,kind:'Corridor',fingerprint:'img-112788dcfdd22082',received:100000}
  const arch={...floor,kind:'Unclassified',fingerprint:'img-6799907980f710a7'}
  const step={...floor,kind:'Step',fingerprint:'',received:180000}
  const layers={recent:[],passages:[]}
  derive(map,[arch,step,{...floor,received:181000},floor,{...floor,x:334},{...step,x:334}],layers)
  assert.deepEqual(visibleLayers(layers,182000000),{recent:[[333,409,'new'],[334,409,'verified']],passages:[[333,409]]})
  assert.deepEqual(visibleLayers(layers,186400000).recent,[[333,409,'verified'],[334,409,'verified']])
  assert.deepEqual(visibleLayers(layers,266400000),{recent:[],passages:[[333,409]]})
  const empty={recent:[],passages:[]}
  derive(map,[arch],empty)
  assert.deepEqual(empty,{recent:[],passages:[]})
})

test('replay unclassified floor, wall and obstacle evidence near 366,371',()=>{
  const map={tiles:[[366,370,'corridor',null,0,true,[],'verified']]}
  const row=(x,y,fingerprint,width=1,height=1)=>({x,y,fingerprint,width,height,kind:'Unclassified'})
  const rows=[row(366,371,'img-b011b2a3af24c328'),{...row(366,371,''),kind:'Step'},
    row(365,372,'img-eea0a9154d0f7b0f',1,2),row(365,372,'img-dd619ea436c7c6eb'),
    row(365,368,'img-a3e8521fa9f4399c',2),row(366,369,'img-b011b2a3af24c328'),
    row(367,368,'img-4479d3bab141d7d9')]
  const patch=derive(map,rows)
  assert.equal(patch.find(t=>t[0]===366&&t[1]===371)[7],'verified')
  assert.deepEqual(patch.map(t=>t[2]),['wall','wall','obstacle','wall','corridor','corridor','corridor'])
})

test('learn a new floor only from distinct approach and step evidence, and retract on contradiction',()=>{
  const map={tiles:[[0,0,'corridor',null,0,true,[],'verified']]}
  const floor=(x,kind='Stable')=>({x,y:0,width:1,height:1,fingerprint:'img-0000000000000abc',kind})
  const step=x=>({...floor(x,'Step'),fingerprint:''})
  const rows=Array.from({length:6},(_,i)=>floor(i+1))
  assert.deepEqual(derive(map,[...rows,step(1)]),[])
  rows.push(step(1),floor(1,'Approach'),floor(2,'Approach'),step(2))
  assert.equal(derive(map,[...rows,...rows]).length,2)
  rows.push(floor(3,'Approach'),step(3))
  const patch=derive(map,rows)
  assert.equal(patch.length,6)
  assert.deepEqual(patch.map(t=>t[7]),['verified','verified','verified','preliminary','preliminary','preliminary'])
  assert.deepEqual(derive(map,rows.slice().reverse()),patch)
  assert.deepEqual(derive(map,[...rows,floor(2,'Withdrawn')]),[])
  assert.deepEqual(derive(map,[...rows,{...floor(2),width:2}]),[])
})

test('learn parallel dividers and repeatedly resisted obstacles with independent path support',()=>{
  const map={tiles:[]},walls=[],rocks=[]
  for(let x=0;x<12;x++){
    for(const y of [0,2]) map.tiles.push([x,y,'corridor',null,0,true,[],'verified'])
    if(x%2===0) walls.push({x,y:1,width:2,height:1,kind:'Stable',fingerprint:'img-1234567890abcdef'})
    if(x<5) rocks.push({x,y:1,width:1,height:1,kind:x<3?'Resisted':'Stable',fingerprint:'img-1234567890abcdef'})
  }
  assert.equal(derive(map,walls).filter(t=>t[2]==='wall').length,12)
  assert.equal(derive(map,rocks).filter(t=>t[2]==='obstacle').length,5)
  assert.deepEqual(derive(map,rocks.slice(1)),[])
  const visit={x:2,y:1,width:1,height:1,kind:'Visit',fingerprint:''}
  assert.deepEqual(derive(map,[...walls,visit]),[])
  assert.deepEqual(derive(map,[...rocks,visit]),[])
})

test('373,384 is a stepped floor under the edge of a wall sprite',()=>{
  const map={tiles:[[372,384,'corridor',null,0,true,[],'verified']]}
  const floor={x:373,y:384,width:1,height:1,fingerprint:'img-4479d3bab141d7d9',kind:'Unclassified'}
  const wall={...floor,y:385,height:2,fingerprint:'img-0fef4301e1ea0579',kind:'Wall'}
  const rock={...floor,y:385,fingerprint:'img-dd619ea436c7c6eb'}
  const step={...floor,fingerprint:'',kind:'Step'}
  const rows=[floor,step,wall,rock]
  const patch=derive(map,rows)
  assert.deepEqual(patch,[[373,384,'corridor',null,0,true,[],'verified'],
    [373,385,'obstacle',null,0,null,[],'preliminary']])
  assert.deepEqual(derive(map,rows.slice().reverse()),patch)
  for(const evidence of [[floor,wall,{...step,kind:'Visit'}],[wall,step],
    [...rows,{...wall,y:384}],[...rows,{...rock,y:384}],[...rows,{...floor,kind:'Wall'}]]) {
    assert(!derive(map,evidence).some(t=>t[0]===373&&t[1]===384))
  }
})
