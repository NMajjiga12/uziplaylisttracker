import test from 'node:test'
import assert from 'node:assert/strict'
import {sortTracks} from '../src/order.js'

test('sort full catalog before pagination, including ties and missing fields',()=>{
  const rows=[
    {id:'1',title:'Track 12',duration:25,position:1,first_seen:'2026-01-02T12:00:00Z'},
    {id:'2',title:'Track 2',duration:45,position:2,first_seen:'2026-01-02T13:00:00+01:00'},
    {id:'3',title:'Alpha',duration:15,position:3,first_seen:'2025-12-31'},
    {id:'4',title:'\u200e',position:4,first_seen:null},
    {id:'5',title:'Bravo',duration:20,position:null,first_seen:'2026-01-03'}
  ]
  for (const [sort,expected] of Object.entries({date:'52134',playlist:'12345',title:'35214',duration:'21534'}))
    assert.equal(sortTracks([...rows],sort).map(r=>r.id).join(''),expected)
  const batch=Array.from({length:432},(_,i)=>({...rows[0],position:i+1}))
  assert.deepEqual(sortTracks(batch,'date').map(r=>r.position),Array.from({length:432},(_,i)=>432-i))
})
