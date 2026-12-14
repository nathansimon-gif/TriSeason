"""Fabrique ciqual.json (à la racine du site) à partir de la table Ciqual de l'Anses (fichier Excel).

Utilisation : python3 tools/ciqual/build.py Table_Ciqual_2025_FR_2025_11_03.xlsx ciqual.json
Chaque aliment : [code, nom, kcal, protéines, glucides, lipides, sodium en mg], pour 100 g.
Sodium absent (« - » dans la table) : null. « traces » ou « < x » : 0.
"""
import json, sys, openpyxl

src, out = sys.argv[1], sys.argv[2]
ws = openpyxl.load_workbook(src, read_only=True)['composition nutritionnelle']
rows = ws.iter_rows(values_only=True)
head = next(rows)

def col(prefix):
    for i, h in enumerate(head):
        if h and ' '.join(str(h).split()).startswith(prefix):
            return i
    raise SystemExit('colonne introuvable : ' + prefix)

KCAL = col('Energie, Règlement UE N° 1169 2011 (kcal')
PROT = col('Protéines, N x 6.25')
GLUC = col('Glucides')
LIP = col('Lipides')
SOD = col('Sodium')

def num(v):
    """None si inconnu, 0 pour traces et « < x »."""
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().lower()
    if s in ('-', ''):
        return None
    if s == 'traces' or s.startswith('<'):
        return 0.0
    try:
        return float(s.replace(',', '.'))
    except ValueError:
        return None

def r(x):
    return None if x is None else (round(x, 1) if x < 10 else round(x))

foods = []
for row in rows:
    name = row[7]
    if not name:
        continue
    p, g, l = num(row[PROT]) or 0, num(row[GLUC]) or 0, num(row[LIP]) or 0
    kcal = num(row[KCAL])
    if kcal is None:
        kcal = 4 * p + 4 * g + 9 * l
    if kcal == 0 and p == g == l == 0 and num(row[SOD]) is None:
        continue
    foods.append([str(row[6]), name, r(kcal), r(p), r(g), r(l), r(num(row[SOD]))])

json.dump(foods, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(foods), 'aliments')
