"""src/ 와 vendor/ 를 합쳐 더블클릭으로 열리는 쏙컷.html 하나를 만든다."""
import json, pathlib
R = pathlib.Path(__file__).parent; S = R/'src'; V = R/'vendor'
safe = lambda s: s.replace('</script', '<\\/script').replace('<!--', '<\\!--')
h = (S/'index.html').read_text()
h = h.replace('/*CSS*/', (S/'style.css').read_text())
h = h.replace('/*TF*/', json.dumps((V/'transformers.min.js').read_text()).replace('<', '\\u003c'))
h = h.replace('/*MB*/', safe((V/'mediabunny.min.js').read_text()))
h = h.replace('/*APP*/', safe('\n'.join((S/f).read_text() for f in ['engine.js', 'sfx.js', 'tts.js', 'stt.js', 'app.js', 'auto.js', 'faces.js', 'deco.js', 'thumb.js', 'hold.js', 'mine.js', 'save.js', 'cut.js', 'inbox.js', 'ui.js'])))
(R/'쏙컷.html').write_text(h); print(round(len(h.encode())/1e6, 2), 'MB')
