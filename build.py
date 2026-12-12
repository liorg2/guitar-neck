# Inline theory.js into the page so index.html works on its own (theory.js stays the source + test target)
import re
html = open('guitar-neck.html').read()
theory = open('theory.js').read()
block = '<script id="theory">\n' + theory + '\n</script>'
if '<script src="theory.js"></script>' in html:
    html = html.replace('<script src="theory.js"></script>', block, 1)
else:
    html = re.sub(r'<script id="theory">.*?</script>', lambda m: block, html, count=1, flags=re.S)
open('guitar-neck.html', 'w').write(html)
print('inlined', len(theory), 'bytes')
