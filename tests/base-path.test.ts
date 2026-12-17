import test from 'node:test';
import assert from 'node:assert/strict';
import { stripBasePath } from '../src/lib/base-path';

test('removes the production basePath so the router does not add it twice', () => {
    assert.equal(stripBasePath('/culture/', '/culture'), '/');
    assert.equal(stripBasePath('/culture', '/culture'), '/');
    assert.equal(stripBasePath('/culture/musical/', '/culture'), '/musical/');
    assert.equal(stripBasePath('/culture/theater', '/culture'), '/theater');
});

test('leaves other paths alone', () => {
    assert.equal(stripBasePath('/', '/culture'), '/');
    assert.equal(stripBasePath('/musical/', '/culture'), '/musical/');
    assert.equal(stripBasePath('/culturefest/', '/culture'), '/culturefest/');
    assert.equal(stripBasePath('/musical/', ''), '/musical/');
    assert.equal(stripBasePath('', '/culture'), '/');
});
