import assert from 'node:assert/strict';
import test from 'node:test';
import { createSearchIndex, processSearchResults } from '../server/utils/search.ts';
import { mergeRankings, searchTerms, selectPassages } from '../server/utils/passages.ts';

test('retrieval finds a definition late in a root section and preserves its anchor', () => {
    const sections = [
        { id: '/network#setup', title: 'LDAP setup', titles: ['Network'], level: 2, content: 'Install ldap-utils.' },
        { id: '/network#directory', title: 'Directories', titles: [], level: 1,
            content: 'Background material. '.repeat(130) + 'LDAP (Lightweight Directory Access Protocol) is a directory protocol.' },
    ];
    const query = 'Was ist LDAP?';
    const lexical = processSearchResults(createSearchIndex(sections), searchTerms(query).join(' '));
    const semantic = { ...lexical[1], id: '/network#directory' };
    const merged = mergeRankings([lexical, [semantic, semantic]]);
    assert.equal(merged.length, 2);
    const { confident, sections: result } = selectPassages(merged, [query], true);
    assert.ok(confident);
    assert.equal(result[0].id, 'network#directory');
    assert.match(result[0].content, /Lightweight Directory Access Protocol/);
    assert.ok(result[0].content.length <= 1000);
    assert.equal(selectPassages(merged, ['What is ZXQ993?'], true).confident, false);
});
