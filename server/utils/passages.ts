import type { SearchResult } from './search';

// Remove conversational words before checking whether a passage covers the actual question.
const stopWords = new Set(('a an the of for to by in on and or with from at is are does do did can how what which why ' +
    'show explain me i you my it its them this that view please ' +
    'der die das den dem des ein eine einer eines einem einen im zu zum zur für von und oder mit ist sind ' +
    'was wie welche welcher welches warum kann ich man mir bitte erkläre funktioniert sie es').split(' '));

export function searchTerms(query: string) {
    return [...new Set((query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(term => !stopWords.has(term)))];
}

export function mergeRankings(lists: SearchResult[][]) {
    const merged = new Map<string, SearchResult>();
    for (const list of lists) {
        const seen = new Set<string>();
        for (const [rank, result] of list.slice(0, 64).entries()) {
            const id = result.id.replace(/^\//, '');
            if (seen.has(id)) continue;
            seen.add(id);
            const score = 1 / (60 + rank + 1);
            const previous = merged.get(id);
            if (previous) previous.score += score;
            else merged.set(id, { ...result, id, score });
        }
    }
    return [...merged.values()].sort((a, b) => b.score - a.score);
}

function definitionPatterns(terms: string[]) {
    return terms.flatMap(term => {
        // Match common definitions and spelled-out acronyms such as Domain Name System.
        const forms = [`\\b${term}\\s+(?:steht für|bedeutet|ist|is|stands for)\\b`, `\\b${term}\\s*[:(]`, `\\(${term}\\)`];
        const patterns = [new RegExp(forms.join('|'), 'iu')];
        if (/^[a-z]{2,6}$/.test(term)) {
            const initials = [...term.toUpperCase()].map(c => c + '[\\p{L}-]+');
            patterns.push(new RegExp('\\b' + initials.join('\\s+'), 'u'));
        }
        return patterns;
    });
}

function bestPassage(text: string, terms: string[], definitions: RegExp[]) {
    let best = { text: '', relevance: -1, covers: false };
    // Overlap windows so a sentence crossing a boundary can still be selected intact.
    for (let offset = 0; offset < text.length; offset += 650) {
        const window = text.slice(offset, offset + 1000).trim();
        if (!window) continue;
        const words = new Set(window.toLowerCase().match(/[\p{L}\p{N}]+/gu));
        const hits = terms.filter(term => words.has(term)).length;
        const defines = definitions.some(pattern => pattern.test(window));
        const relevance = hits / Math.max(terms.length, 1) + (defines ? 2 : 0);
        const covers = definitions.length ? defines && (terms.length === 1 || hits === terms.length) : hits > 0 && hits === terms.length;
        if (relevance > best.relevance) best = { text: window, relevance, covers };
        if (offset + 1000 >= text.length) break;
    }
    return best;
}

export function selectPassages(ranked: SearchResult[], queries: string[], definition: boolean) {
    const alternatives = queries.map(searchTerms).filter(terms => terms.length)
        .map(terms => ({ terms, definitions: definition ? definitionPatterns(terms) : [] }));
    const candidates = ranked.flatMap(section => {
        if (!section.content?.trim()) return [];
        let best = { text: section.content.slice(0, 1000), relevance: 0, covers: false };
        for (const { terms, definitions } of alternatives) {
            const passage = bestPassage(section.content, terms, definitions);
            if (passage.relevance > best.relevance) best = passage;
        }
        return [{ section: { ...section, content: best.text }, ...best }];
    });
    candidates.sort((a, b) => b.relevance - a.relevance || b.section.score - a.section.score);
    const seen = new Set<string>();
    const confident = candidates.some(candidate => candidate.covers);
    const sections = [];
    for (const { section, covers } of candidates) {
        if (confident && !covers) continue;
        if (seen.has(section.content)) continue;
        seen.add(section.content);
        sections.push(section);
        if (sections.length === 5) break;
    }
    return { sections, confident };
}
