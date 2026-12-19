"""Run from Christmas-Town. Cloudflare credentials stay in the environment."""
import json, os, re, subprocess, sys, urllib.request, urllib.error
from pathlib import Path

db = '4f93bf33-4000-403e-b238-7350980ef010'
root = 'https://api.cloudflare.com/client/v4/accounts/' + os.environ['CLOUDFLARE_ACCOUNT_ID'] + '/d1/database/' + db
def cf(path='', body=None):
    req = urllib.request.Request(root+path, headers={
        'Authorization':'Bearer '+os.environ['CLOUDFLARE_API_TOKEN'], 'Content-Type':'application/json'},
        data=json.dumps(body).encode() if body else None)
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            result=json.load(r)
    except urllib.error.HTTPError as e:
        raise SystemExit('Cloudflare HTTP '+str(e.code)+' '+str([v['code'] for v in json.load(e)['errors']])) from None
    if not result['success']:
        raise SystemExit('D1 request failed')
    return result['result']

def query(sql,*params):
    response=cf('/query',dict(sql=sql,params=params))
    if not all(row['success'] for row in response):
        raise SystemExit('D1 query failed')
    return response[-1]['results']

def publish():
    base='https://api.github.com/repos/RelaxSweety/Torn-Scripts/commits?sha=main&path=Christmas-Town%2Fdata%2Fmap.json&per_page=1'
    with urllib.request.urlopen(base,timeout=20) as r:
        head=json.load(r)[0]
    sha=head['sha']
    if not re.fullmatch('[a-f0-9]{40}',sha): raise SystemExit('Invalid SHA')
    url='https://raw.githubusercontent.com/RelaxSweety/Torn-Scripts/'+sha+'/Christmas-Town/data/map.json'
    with urllib.request.urlopen(url,timeout=20) as r:
        raw=r.read()
    if raw!=Path('data/map.json').read_bytes(): raise SystemExit('Local map differs from published GitHub map')
    subprocess.run(['node','--input-type=module','-e',
        "import {validate} from './public/schema.js';import fs from 'node:fs';validate(JSON.parse(fs.readFileSync('data/map.json')))"],check=True)
    query('INSERT INTO publication(slot,sha,updated,document) VALUES(1,?,?,?) ON CONFLICT(slot) DO UPDATE SET sha=excluded.sha,updated=excluded.updated,document=excluded.document',
          sha,head['commit']['committer']['date'],raw.decode())
    if json.loads(query('SELECT document FROM publication')[0]['document'])!=json.loads(raw):
        raise SystemExit('Readback failed')
    print(sha,'verified')

if __name__=='__main__':
    if cf()['name']!='christmas-town-labyrinth': raise SystemExit('Unexpected database')
    op=sys.argv[1]
    if op=='init':
        for sql in Path('src/schema.sql').read_text().split(';'):
            if sql.strip(): query(sql)
    elif op=='publish': publish()
    elif op in ('approve','revoke'):
        code=sys.argv[2].lower()
        if not re.fullmatch('[a-f0-9]{24}',code): raise SystemExit('Invalid device code')
        query('INSERT INTO devices(id,active) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET active=excluded.active',code,int(op=='approve'))
    elif op=='review':
        for row in query("SELECT * FROM review WHERE assessment!='existing' ORDER BY assessment,x,y"):
            print(json.dumps(row))
    elif op!='status': raise SystemExit('Choose init, publish, approve CODE, revoke CODE, review or status')
    print(query('SELECT (SELECT count(*) FROM published_cells) cells,(SELECT count(*) FROM devices WHERE active=1) devices,(SELECT count(*) FROM observations) observations,(SELECT sha FROM publication) sha'))
