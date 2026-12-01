import type { H3Event } from 'h3';
import { createSearchIndex, processSearchResults, type Section, type SearchResultsResponse } from '../utils/search';

type SearchIndex = ReturnType<typeof createSearchIndex>;
let index: Promise<SearchIndex> | undefined;

async function loadSections(event: H3Event, rebuild: boolean) {
  if (!import.meta.dev && !rebuild) {
    const sections = await useStorage('lexica-search').getItem<Section[]>('sections.json');
    if (sections) return sections;
  }
  return await queryCollectionSearchSections(event, 'docs');
}

function getSearchIndex(event: H3Event, rebuild: boolean) {
  if (!index || rebuild) {
    const pending = loadSections(event, rebuild).then(createSearchIndex);
    index = pending;
    pending.catch(() => { if (index === pending) index = undefined; });
  }
  return index;
}

export default defineCachedEventHandler(async (event): Promise<SearchResultsResponse> => {
  const query = ((getQuery(event).q as string) || '').trim();
  const page = parseInt((getQuery(event).page as string) || '1', 10);
  const pageSize = parseInt((getQuery(event).pageSize as string) || '10', 10);
  const rebuildCache = getQuery(event).rebuildCache === 'true';

  if (!query || query.length < 2) {
    return { results: [], folders: [], total: 0, page, pageSize };
  }
  const searchIndex = await getSearchIndex(event, rebuildCache);

  const filteredResults = processSearchResults(searchIndex, query);

  // paginate
  const paginatedResults = filteredResults.slice((page - 1) * pageSize, page * pageSize).map(result => {
    // remove content from result for search results
    const { content, ...rest } = result;
    return rest;
  });

  return {
    results: paginatedResults,
    total: filteredResults.length,
    folders: [],
    page,
    pageSize
  };
}, { shouldBypassCache: event => getQuery(event).rebuildCache === 'true' });
