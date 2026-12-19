import worker from '../src/worker.js'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const start=performance.now()
const response=await worker.fetch(new Request('https://local/map.json'),{})
const result=await response.json()
console.log(response.status,result.sha,Math.round(performance.now()-start),'ms')
assert.equal(response.status,200)
assert.deepEqual(result.map,JSON.parse(readFileSync('data/map.json')))
