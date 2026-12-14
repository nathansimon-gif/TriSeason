"""Écrit dans nutrition.html (liste FOODS) le sodium (na, en mg) de chaque aliment relié à la table Ciqual dans liens.txt.

Utilisation : python3 tools/ciqual/appliquer.py   (depuis la racine du dépôt ; relancer après avoir changé liens.txt)
- na = moyenne du sodium des lignes Ciqual listées, pour 100 g / 100 ml (ou par unité : poids de l'unité déduit des macros, ou w=…).
- « ! » : glucides, protéines et lipides viennent aussi de Ciqual (quand ceux de la liste étaient faux).
- Écrit aussi aliments.tsv, à relire (aliment, lignes Ciqual choisies, sodium).
"""
import re, json, statistics, unicodedata

def norm(t):
    t = unicodedata.normalize('NFD', t.lower().replace('œ', 'oe'))
    return ' '.join(re.sub(r'[^a-z0-9 ]+', ' ', ''.join(c for c in t if unicodedata.category(c) != 'Mn')).split())

C = json.load(open('ciqual.json', encoding='utf-8'))
N = [(f, norm(f[1])) for f in C]
def resolve(q):
    q = norm(q)
    for pred in (lambda n: n == q, lambda n: n.startswith(q), lambda n: q in n):
        hit = [f for f, n in N if pred(n)]
        if hit: return min(hit, key=lambda f: len(f[1]))
    raise SystemExit('introuvable dans Ciqual : ' + q)

links = {}
for ln in open('tools/ciqual/liens.txt', encoding='utf-8'):
    ln = ln.strip()
    if not ln or ln.startswith('#'): continue
    parts = [p.strip() for p in ln.split('|')]
    extra = parts[2:]
    links[int(parts[0])] = ([q.strip() for q in parts[1].split(';') if q.strip()], '!' in extra,
                            next((float(x[2:]) for x in extra if x.startswith('w=')), None),
                            next((x[4:] for x in extra if x.startswith('cru=')), None))

def num(v):
    return ('%.1f' % v).rstrip('0').rstrip('.')

html = open('nutrition.html', encoding='utf-8').read()
a = html.index('const FOODS = ['); b = html.index('\n];', a)
lines = html[a:b].split('\n')
pat = re.compile(r'(keys:\[(?:.*?)\],\s*)g:([\d.]+),(\s*)p:([\d.]+),(\s*)l:([\d.]+),(\s*portion:(\d+),\s*unit:"([^"]+)")')
out, tsv, idx = [], [], 0
for ln in lines:
    ln = re.sub(r',\s*raw:\{[^}]*\}', '', ln)     # on repart de zéro (valeurs avant cuisson, puis sodium)
    ln = re.sub(r'\s*na:[\d.]+,', '', ln)
    m = pat.search(ln)
    if not m:
        out.append(ln); continue
    i = idx; idx += 1
    if i in links:
        qs, mac, w, cru = links[i]
        fs = [resolve(q) for q in qs]
        sod = [f[6] for f in fs if f[6] is not None]
        g, p, l = float(m.group(2)), float(m.group(4)), float(m.group(6))
        cg, cp, cl = (statistics.mean(f[k] or 0 for f in fs) for k in (4, 3, 5))
        unit = m.group(9)
        if mac:
            k = (w / 100) if (unit not in ('g', 'ml') and w) else 1
            g, p, l = cg * k, cp * k, cl * k
        if sod:
            na = statistics.mean(sod)
            if unit not in ('g', 'ml'):
                if w is None:
                    w = (g + p + l) / max(cg + cp + cl, 0.5) * 100
                    w = min(max(w, 5), 600)
                na = na * w / 100
            na = round(na) if na >= 10 else round(na, 1)
        else:
            na = None
        head = ln[:m.start()] + m.group(1)
        newvals = ('g:%s,%sp:%s,%sl:%s,' % (num(g), m.group(3), num(p), m.group(5), num(l))) if mac else ('g:%s,%sp:%s,%sl:%s,' % (m.group(2), m.group(3), m.group(4), m.group(5), m.group(6)))
        nastr = (' na:%s,' % (('%g' % na))) if na is not None else ''
        ln = head + newvals + nastr + m.group(7) + ln[m.end():]
        if cru:   # même aliment avant cuisson : « riz cru 80 g » (valeurs pour 100 g, portion en g)
            names, portion = cru.rsplit('@', 1)
            cf = [resolve(q) for q in names.split(';')]
            def mean(k): return statistics.mean(f[k] or 0 for f in cf)
            csod = [f[6] for f in cf if f[6] is not None]
            rawna = ('%g' % (round(statistics.mean(csod)) if statistics.mean(csod) >= 10 else round(statistics.mean(csod), 1))) if csod else None
            raw = '{ g:%s, p:%s, l:%s,%s portion:%s }' % (num(mean(4)), num(mean(3)), num(mean(5)), (' na:%s,' % rawna) if rawna else '', portion)
            ln = re.sub(r'\s*\},?\s*$', lambda mm: ', raw:' + raw + mm.group(0), ln, count=1)
        tsv.append('%d\t%s\t%s\t%s\t%s' % (i, re.search(r'"([^"]+)"', ln).group(1), ' ; '.join(f[1] for f in fs), '' if na is None else '%g' % na, ('macros Ciqual ' if mac else '') + ('cru : ' + cru if cru else '')))
    out.append(ln)
html = html[:a] + '\n'.join(out) + html[b:]
open('nutrition.html', 'w', encoding='utf-8').write(html)
open('tools/ciqual/aliments.tsv', 'w', encoding='utf-8').write('n°\taliment\tlignes Ciqual\tsodium (mg)\tremarque\n' + '\n'.join(tsv) + '\n')
print(len(links), 'aliments reliés,', idx, 'aliments dans la liste')
