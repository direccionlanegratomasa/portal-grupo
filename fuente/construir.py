import os, sys
b = os.path.dirname(os.path.abspath(__file__))
h = open(os.path.join(b, 'plantilla.html')).read()
h = h.replace('/*FUENTES*/', open(os.path.join(b, 'fuentes.css')).read()).replace('/*BASE*/', open(os.path.join(b, 'base.css')).read()).replace('__API__', sys.argv[1])
open(sys.argv[2], 'w').write(h); print('ok', len(h))
