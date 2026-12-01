import { readDocSections } from '../utils/search-index';

export default defineCachedEventHandler(event => readDocSections(event), {
    shouldBypassCache: () => import.meta.prerender === true,
});
