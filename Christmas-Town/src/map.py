"""Migrate the fixed legacy grid or export a compatibility SVG."""
import json, sys, xml.etree.ElementTree as ET
from pathlib import Path

colors = dict(corridor='#b9cbd8', wall='#394653', obstacle='#d3a45e',
              unknown='#805c87', possibleExit='#74d9ad')
source = Path('data/map.json')

def migrate(path):
    root = ET.parse(path).getroot()
    tiles, markers = {}, {'exits': []}
    for el in root.iter():
        tag = el.tag.split('}')[-1]
        if tag == 'text' and el.text in ('S','P','↔'):
            x = round((int(el.get('x'))-139)/18)+340
            y = 365+round((1194-int(el.get('y')))/18)
            if el.text=='P': markers['latest']=[x,y]
            else:
                markers.setdefault('start',[x,y])
                markers.setdefault('portals',[]).append([x,y])
        elif tag == 'rect' and el.get('fill') != '#111923':
            dx, dy = int(el.get('x'))-137, 1180-int(el.get('y'))
            if dx%18 or dy%18 or el.get('width')!='17' or el.get('height')!='17':
                raise ValueError('Unexpected legacy grid')
            x, y = 340+dx//18, 365+dy//18
            kind = next(k for k,v in colors.items() if v==el.get('fill'))
            if (x,y) in tiles:
                raise ValueError(f'Conflicting observations at {x},{y}')
            if kind=='possibleExit':
                markers['exits'].append([x,y])
            tiles[x,y] = [x,y,kind,None,0,dict(wall=False,corridor=True,obstacle=False).get(kind),
                          [],'uncertain' if kind in ('unknown','possibleExit') else 'preliminary']
    if not tiles or len(markers)!=4:
        raise ValueError('Incomplete legacy map')
    return dict(version=1, markers=markers, assets={}, conflicts=[], tiles=sorted(tiles.values()))

def encode(data):
    meta = {k:v for k,v in data.items() if k!='tiles'}
    return json.dumps(meta,indent=2)[:-1].rstrip()+',\n  "tiles": [\n'+',\n'.join(
        '    '+json.dumps(t,separators=(',',':')) for t in sorted(data['tiles']))+'\n  ]\n}\n'

def export(data):
    rows = sorted(data['tiles'])
    xs,ys = zip(*(t[:2] for t in rows))
    if len(set(zip(xs,ys)))!=len(rows):
        raise ValueError('Duplicate coordinates')
    left,top = min(min(xs),338),max(max(ys),428)
    w,h = max(800,180+18*(max(xs)-left)),max(1360,200+18*(top-min(ys)))
    def pos(x,y):
        return 137+18*(x-340),1180-18*(y-365)
    ox,oy = 18*(left-338),18*(428-top)
    lines = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{ox} {oy-60} {w} {h}">',
             f'<rect x="{ox}" y="{oy-60}" width="{w}" height="{h}" fill="#111923"/>',
             '<g fill="white" font-family="sans-serif" font-size="12">',
             f'<text x="{ox+40}" y="{oy-25}" font-size="23">Christmas Town — Labyrinth · North ↑</text>']
    for x,y,kind,*rest in rows:
        a,b=pos(x,y)
        fill=colors['possibleExit' if [x,y] in data['markers']['exits'] else kind]
        lines.append(f'<rect x="{a}" y="{b}" width="17" height="17" fill="{fill}"/>')
    for x in sorted(set(xs)):
        if x%5==0: lines.append(f'<text x="{pos(x,top)[0]}" y="{oy+25}">{x}</text>')
    for y in sorted(set(ys)):
        if y%5==0: lines.append(f'<text x="{ox+15}" y="{pos(left,y)[1]+13}">{y}</text>')
    for point in data['markers'].get('portals',[data['markers']['start']]):
        a,b=pos(*point)
        lines.append(f'<circle cx="{a+8}" cy="{b+8}" r="11" fill="#78e4c5"/>')
        lines.append(f'<text x="{a+2}" y="{b+14}" font-size="15" font-weight="bold" fill="#09151f">↔</text>')
    a,b=pos(*data['markers']['latest'])
    lines.append(f'<text x="{a+2}" y="{b+14}" font-size="15" fill="#ff4545">P</text>')
    lines.extend([f'<text x="{ox+40}" y="{oy+h-110}">Light: corridor · Dark gray: wall · Gold: obstacle · Purple: uncertain</text>',
                  f'<text x="{ox+40}" y="{oy+h-85}">↔ Enter/Exit · P: latest position · Green: possible exit · Background: unmapped</text>',
                  '</g></svg>'])
    return '\n'.join(lines)+'\n'

if __name__=='__main__':
    if sys.argv[1]=='import':
        print(encode(migrate(sys.argv[2])),end='')
    elif sys.argv[1]=='export':
        print(export(json.loads(source.read_text())),end='')
    else:
        sys.exit('Use import FILE or export')
