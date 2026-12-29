import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as main from 'touchme-joystick'; // by its name, as games import it
import * as three from 'touchme-joystick/three';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('npm package', () => {
    it('does not need Three.js without its renderers', () => {
        const visited = new Set();
        const visit = (url) => {
            if (visited.has(url.href)) return;
            visited.add(url.href);
            for (const [, path] of readFileSync(url, 'utf8').matchAll(/(?:from|import) ['"](.+?)['"]/g)) {
                assert.ok(path.startsWith('.'), `${url.pathname} imports ${path}`);
                visit(new URL(path, url));
            }
        };
        visit(new URL('../src/index.js', import.meta.url));
        assert.ok(visited.size > 8);
    });

    for (const [types, exported] of [['types/index.d.ts', main], ['types/three.d.ts', three]]) {
        it(`${types} has the same exports as the code`, () => {
            const typed = [...read(types).matchAll(/^export (?:class|const) (\w+)/gm)].map(([, name]) => name);
            assert.deepEqual(typed.sort(), Object.keys(exported).sort());
        });
    }

    it('types every public method', () => {
        const types = read('types/index.d.ts') + read('types/three.d.ts');
        // Called by the library itself, or for controls that aren't created by the device
        const internal = ['constructor', 'addControl'];
        for (const [name, value] of Object.entries({ ...main, ...three })) {
            if (typeof value !== 'function') continue;
            for (const method of Object.getOwnPropertyNames(value.prototype)) {
                if (method.startsWith('_') || internal.includes(method)) continue;
                assert.match(types, new RegExp(`\\b${method}(<.*?>)?\\(`), `${name}.${method}()`);
            }
        }
    });

    it('StandardMapping has the typed values', () => {
        const typed = Object.fromEntries([...read('types/index.d.ts').matchAll(/readonly ([A-Z_]+): (\d+);/g)]
            .map(([, name, value]) => [name, Number(value)]));
        assert.deepEqual(typed, { ...main.StandardMapping.buttons, ...main.StandardMapping.axes });
    });
});
