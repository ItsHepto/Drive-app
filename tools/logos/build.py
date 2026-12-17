import json, os, re, sys
# usage: npm pack simple-icons@16.41.0 && tar xzf simple-icons-*.tgz && python3 tools/logos/build.py package
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
SI = sys.argv[1] if len(sys.argv) > 1 else 'package'
OUT = os.path.join(ROOT, 'img/logos')
os.makedirs(OUT, exist_ok=True)
data = {x['slug']: x for x in json.load(open(SI + '/data/simple-icons.json'))}
# our make id -> Simple Icons slug
M = {'toyota':'toyota','audi':'audi','porsche':'porsche','ford':'ford','bmw':'bmw','lamborghini':'lamborghini','chevrolet':'chevrolet','volkswagen':'volkswagen','tesla':'tesla','nissan':'nissan','mercedes-amg':'amg','mclaren':'mclaren','mazda':'mazda','honda':'honda','ferrari':'ferrari','subaru':'subaru','kia':'kia','hyundai':'hyundai','cadillac':'cadillac','acura':'acura','volvo':'volvo','rolls-royce':'rollsroyce','rimac':'rimacautomobili','mitsubishi':'mitsubishi','koenigsegg':'koenigsegg','jeep':'jeep','bugatti':'bugatti','bentley':'bentley','aston-martin':'astonmartin','ram':'ram','chrysler':'chrysler','infiniti':'infiniti','mini':'mini','fiat':'fiat','maserati':'maserati','polestar':'polestar','lucid':'lucid','smart':'smart','suzuki':'suzuki','peugeot':'peugeot','renault':'renault','citroen':'citroen','seat':'seat','opel':'opel','dacia':'dacia','mg':'mg'}
man = {}
for mid, s in M.items():
    x = data.get(s); f = SI + '/icons/' + s + '.svg'
    if not x or not os.path.exists(f): print('missing', mid); continue
    svg = open(f).read()
    assert re.fullmatch(r'<svg role="img" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><title>[^<]*</title><path d="[^"<>]*"/></svg>\s*', svg), mid
    open(os.path.join(OUT, mid + '.svg'), 'w').write(svg)
    man[mid] = {'t': x['title'], 'src': x.get('source', ''), 'g': x.get('guidelines', '') or ''}
# Marks Simple Icons doesn't carry: Public Domain files from Wikimedia Commons (trademarked; see NOTICE.md).
# The committed SVGs were cropped to the emblem (viewBox only); this keeps them in the manifest.
EXTRA = {
    'mercedes-benz': ('Mercedes-Benz', 'https://commons.wikimedia.org/wiki/File:Mercedes-Benz_Star_2022.svg'),
    'lexus': ('Lexus', 'https://commons.wikimedia.org/wiki/File:Lexus_logo.svg'),
    'dodge': ('Dodge', 'https://commons.wikimedia.org/wiki/File:Dodge_2022_logo.svg'),
    'rivian': ('Rivian', 'https://commons.wikimedia.org/wiki/File:Rivian_logo.svg'),
}
for mid, (t, src) in EXTRA.items():
    if os.path.exists(os.path.join(OUT, mid + '.svg')) and mid not in man:
        man[mid] = {'t': t, 'src': src, 'g': '', 'lic': 'Public domain (Wikimedia Commons)'}
js = '/* Manufacturer logo marks: monochrome SVGs from Simple Icons (simpleicons.org, CC0 1.0), plus four Public Domain files\n   from Wikimedia Commons (Mercedes-Benz, Lexus, Dodge, Rivian), in img/logos.\n   Logos are trademarks of their owners, shown only to identify the manufacturer. No endorsement is implied.\n   Rebuild with tools/logos/build.py. See img/logos/NOTICE.md. */\n(function (D) {\n  D.LOGOS = ' + json.dumps(man, separators=(',', ':')) + ';\n})(window.D);\n'
open(os.path.join(ROOT, 'js/logos.js'), 'w').write(js)
print(len(man), 'logos')
