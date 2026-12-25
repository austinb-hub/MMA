"""Takes ways found on another machine out of a text that holds them as JSON pairs and writes them into ways.ts. python3 tools/pc/take.py FILE..."""
import json, re, sys
found = {}
for f in sys.argv[1:]:
    t = open(f, errors='ignore').read()
    for _ in range(4): t = t.replace('\\\\', '\\').replace('\\"', '"')
    for m in re.finditer(r'\["((?:m|s|u)\d+[^"\]]*)",(\[(?:\[[-\d.,]+\],?)*\])\]', t): found[m[1]] = json.loads(m[2])
p = 'src/render/anim/grapple/ways.ts'; s = open(p).read(); have = {m[1]: json.loads(m[2]) for m in re.finditer(r"^  '([^']+)': (\[.*\]),$", s, re.M)}
have.update(found); head = s[:s.index('= {') + 3]
open(p, 'w').write(head + '\n' + '\n'.join(f"  '{k}': {json.dumps(v, separators=(',', ':'))}," for k, v in sorted(have.items()) if v) + '\n};\n'); print('taken', len(found), 'all', len(have))
