import test from 'node:test'
import assert from 'node:assert/strict'
import {paths,shortestPath} from '../public/route.js'
test('shortest route excludes blocked, disputed, missing and diagonal shortcuts',()=>{
  const tile=(x,y,kind='corridor',walk=null,status='preliminary')=>[x,y,kind,null,0,walk,[],status]
  for(const block of [tile(1,1,'wall'),tile(1,1,'unknown'),tile(1,1,'obstacle'),tile(1,1,'corridor',false),tile(1,1,'corridor',true,'conflict')]){
    const grid=paths([tile(0,1),block,tile(2,1),tile(0,0),tile(1,0),tile(2,0),tile(3,2)])
    assert.deepEqual(shortestPath(grid,[0,1],[2,1]),[[0,1],[0,0],[1,0],[2,0],[2,1]])
    assert.equal(shortestPath(grid,[0,1],[3,2]),null)
    assert.equal(shortestPath(grid,[0,1],[1,1]),null)
    assert.deepEqual(shortestPath(grid,[0,1],[0,1]),[[0,1]])
  }
})
