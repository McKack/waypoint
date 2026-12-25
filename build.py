#!/usr/bin/env python3
"""Build Waypoko into dist/: one self-contained index.html plus the static assets.

    python3 build.py            # build to dist/
    python3 build.py --check    # also syntax-check the bundled JS with node
    python3 build.py --site     # also build the website into public/ (landing page, join and sign-in relay, policies)

Sources:
  src/shell.html     page shell (head, icon sprite, header, nav, dialogs) with /*CSS*/ and /*JS*/ slots
  src/*.css, src/*.js
  src/plans/*.svg    Narita floor plans, inlined into data.js at /*PLAN_1F*/ and /*PLAN_B1F*/
"""
import os, shutil, subprocess, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC, DIST = os.path.join(ROOT, 'src'), os.path.join(ROOT, 'dist')
STATIC = ['privacy.html', 'terms.html', 'icons', 'vendor']
PUBLIC = os.path.join(ROOT, 'public')


def read(*p):
    with open(os.path.join(SRC, *p), encoding='utf-8') as f:
        return f.read()


def build():
    css = read('app.css') + '\n' + read('views.css')
    data = read('data.js').replace('/*PLAN_1F*/', read('plans', '1f.svg')).replace('/*PLAN_B1F*/', read('plans', 'b1f.svg'))
    mark = '// ============ BOOT ============'
    app = read('app.js')
    assert mark in app, 'BOOT marker missing from app.js'
    app = app.replace(mark, '\n'.join(read(f) for f in ('native.js', 'trips.js', 'tap.js', 'weather.js', 'conflicts.js', 'flags.js', 'photo.js', 'today.js', 'glyphs.js', 'map.js', 'offline.js', 'discover.js', 'sense.js', 'assist.js', 'google.js', 'gmerge.js', 'share.js', 'entry.js', 'perf.js', 'brief.js', 'taxi.js', 'alarm.js')) + '\n' + mark, 1)
    js = '\n'.join([data, read('speak.js'), read('learn.js'), app])
    shell = read('shell.html')
    assert '/*CSS*/' in shell and '/*JS*/' in shell, 'shell.html needs /*CSS*/ and /*JS*/ slots'
    html = shell.replace('/*CSS*/', css, 1).replace('/*JS*/', js, 1)

    if os.path.isdir(DIST):
        shutil.rmtree(DIST)
    os.makedirs(DIST)
    with open(os.path.join(DIST, 'index.html'), 'w', encoding='utf-8') as f:
        f.write(html)
    for name in STATIC:
        s, d = os.path.join(ROOT, name), os.path.join(DIST, name)
        (shutil.copytree if os.path.isdir(s) else shutil.copy2)(s, d)
    open(os.path.join(DIST, '.nojekyll'), 'w').close()
    return html, '{\n' + js + '\n}'


def site():
    """The website: the app is Android-only now, so GitHub Pages serves a landing page and the few pages the app links to."""
    if os.path.isdir(PUBLIC):
        shutil.rmtree(PUBLIC)
    shutil.copytree(os.path.join(ROOT, 'site'), PUBLIC)
    for name in ('privacy.html', 'terms.html'):
        shutil.copy2(os.path.join(ROOT, name), os.path.join(PUBLIC, name))
    os.makedirs(os.path.join(PUBLIC, 'icons'))
    for name in ('favicon-64.png', 'icon-192.png', 'google-logo-120.png'):
        shutil.copy2(os.path.join(ROOT, 'icons', name), os.path.join(PUBLIC, 'icons', name))
    open(os.path.join(PUBLIC, '.nojekyll'), 'w').close()


if __name__ == '__main__':
    if '--site' in sys.argv:
        site()
        print('public/ built')
    html, js = build()
    print(f'dist/index.html {len(html):,} bytes')
    if '--check' in sys.argv:
        tmp = os.path.join(DIST, '.app-check.js')
        with open(tmp, 'w', encoding='utf-8') as f:
            f.write(js)
        r = subprocess.run(['node', '--check', tmp])
        os.remove(tmp)
        sys.exit(r.returncode)
