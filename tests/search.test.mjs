import assert from 'node:assert/strict';
import test from 'node:test';
import { createSearchIndex, processSearchResults } from '../server/utils/search.ts';

test('a reusable search index preserves ranking, result independence and rebuilds', () => {
    const sections = [
        { id: '/a', title: 'A', titles: ['Netzwerk'], content: 'TCP', level: 1 },
        { id: '/b', title: 'B', titles: ['Netzwerk'], content: 'TCP/IP', level: 2 },
    ];
    const index = createSearchIndex(sections);
    const results = processSearchResults(index, ' TCP ');
    assert.deepEqual(results.map(({ id, score }) => [id, score]), [['a', 23], ['b', 15]]);
    results[0].score = 0;
    assert.equal(processSearchResults(index, 'tcp')[0].score, 23);
    assert.deepEqual(processSearchResults(index, '!!!'), []);
    assert.equal(processSearchResults(index, 'lexa')[0].id, 'lexa');

    const updated = createSearchIndex([{ ...sections[0], content: 'UDP' }]);
    assert.deepEqual(processSearchResults(updated, 'tcp'), []);
    assert.equal(processSearchResults(updated, 'udp')[0].url, '/docs/a');
});
