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

def terrain_review(records, published):
    """Project only reviewed, size-matched terrain. Never change a published cell here."""
    source=Path('userscripts/render-probe.user.js').read_text()
    rules,_=json.JSONDecoder().raw_decode(source.split('const terrainPatterns=',1)[1].lstrip())
    known={(r[0],r[1]):r for r in published['tiles']}
    groups={}
    visits=set()
    for row in records:
        x,y=row['x'],row['y']
        kind=row['kind']
        if kind in ('Visit','Step'):
            visits.add((x,y))
            groups.setdefault((x,y),set()).add('corridor')
            continue
        rule=rules.get(row['fingerprint'])
        if not rule or rule[:2]!=[row['width'],row['height']]: continue
        if kind not in ('Unclassified',rule[2]):
            groups.setdefault((x,y),set()).add('review')
            continue
        for i in range(rule[0]):
            for j in range(rule[1]):
                groups.setdefault((x+i,y-j),set()).add(rule[2].lower())
    additions=[]
    disputes=[]
    for point,types in sorted(groups.items()):
        if types=={'wall','obstacle'}: types={'obstacle'}
        old=known.get(point)
        if len(types)!=1 or 'review' in types or (old and old[2] not in types):
            disputes.append({'at':point,'observed':sorted(types),'published':old and old[2]})
        elif not old:
            additions.append([*point,next(iter(types)),None,0,True if point in visits else None,[],'preliminary'])
    return {'candidates':additions,'review':disputes}

if __name__=='__main__':
    if cf()['name']!='christmas-town-labyrinth': raise SystemExit('Unexpected database')
    op=sys.argv[1]
    if op=='init':
        import sqlite3
        sql=''
        for line in Path('src/schema.sql').read_text().splitlines(True):
            sql+=line
            if sqlite3.complete_statement(sql):
                query(sql)
                sql=''
        if sql.strip(): raise SystemExit('Incomplete schema statement')
        if not any(c['name']=='layers' for c in query('PRAGMA table_info(automatic_map)')):
            query('ALTER TABLE automatic_map ADD COLUMN layers TEXT')
    elif op=='publish': publish()
    elif op in ('approve','revoke'):
        code=sys.argv[2].lower()
        if not re.fullmatch('[a-f0-9]{24}',code): raise SystemExit('Invalid device code')
        query('INSERT INTO devices(id,active) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET active=excluded.active',code,int(op=='approve'))
    elif op=='status':
        state=query("""SELECT p.sha,p.document,a.tiles,a.revision,a.updated,a.generation,a.applied,
          a.base_sha,(SELECT count(*) FROM devices WHERE active=1) devices,
          (SELECT count(*) FROM observations) observations,
          (SELECT count(*) FROM portal_events) portalEvents
          FROM publication p JOIN automatic_map a USING(slot) WHERE slot=1""")[0]
        base=json.loads(state.pop('document'))['tiles']
        patch=json.loads(state.pop('tiles'))
        current=state.pop('base_sha')==state['sha'] and state['generation']==state['applied']
        state.update(baselineCells=len(base),pending=not current)
        if current:
            cells={tuple(t[:2]):t for t in base+patch}
            state.update(liveCells=len(cells),addedCells=len(cells)-len(base),
                upgradedCells=len(base)+len(patch)-len(cells),
                verifiedCells=sum(t[7]=='verified' for t in cells.values()))
        print(json.dumps(state,indent=2))
        sys.exit(0)
    elif op=='terrain':
        pub=query('SELECT sha,document FROM publication WHERE slot=1')[0]
        rows=query('SELECT DISTINCT x,y,fingerprint,width,height,kind FROM observations')
        print(json.dumps(dict(baseRevision=pub['sha'],**terrain_review(rows,json.loads(pub['document'])))))
        sys.exit(0)
    elif op=='review':
        for row in query("SELECT * FROM review WHERE assessment!='existing' ORDER BY assessment,x,y"):
            print(json.dumps(row))
    else: raise SystemExit('Choose init, publish, approve CODE, revoke CODE, terrain, review or status')
    print(query('SELECT (SELECT count(*) FROM published_cells) cells,(SELECT count(*) FROM devices WHERE active=1) devices,(SELECT count(*) FROM observations) observations,(SELECT sha FROM publication) sha'))
