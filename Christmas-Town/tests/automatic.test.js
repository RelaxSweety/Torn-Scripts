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
