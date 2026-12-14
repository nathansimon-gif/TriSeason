# Table Ciqual (Anses)

Source : table de composition nutritionnelle des aliments Ciqual 2025 de l'Anses (Licence Ouverte), 3 484 aliments.

- `build.py` fabrique `../../ciqual.json` (la recherche d'aliments de Nutrition) à partir du fichier Excel de l'Anses :
  `python3 tools/ciqual/build.py Table_Ciqual_2025_FR_2025_11_03.xlsx ciqual.json`
- `liens.txt` relie chaque aliment de la reconnaissance du texte (liste `FOODS` de nutrition.html) à une ou plusieurs lignes Ciqual
  (moyenne du sodium s'il y en a plusieurs). Le numéro est l'ordre dans `FOODS` : **si on ajoute un aliment au milieu de la liste, renuméroter**.
  Options : `| !` les macros viennent aussi de Ciqual ; `| w=50` poids d'une unité en g ; `| cru=Nom Ciqual;Autre@70` valeurs avant cuisson (portion en g).
- `appliquer.py` écrit ces choix dans `nutrition.html` (`na`, `raw`) et fabrique `aliments.tsv`, **à relire** (aliment, lignes Ciqual, sodium).
  Relancer depuis la racine du dépôt : `python3 tools/ciqual/appliquer.py`.
