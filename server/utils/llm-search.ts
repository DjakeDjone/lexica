import type { H3Event } from 'h3';
import type { ChatCompletionMessageParam } from 'groq-sdk/resources/chat/completions';
import { LEXA_CHAT_MODEL } from './llm/config';
import { createGroqClient } from './llm/shared';
import { getSearchIndex } from './search-index';
import { processSearchResults, type SearchResult } from './search';
import { mergeRankings, searchTerms, selectPassages } from './passages';
import { searchVectors } from './vector-search';

async function expandQuestion(question: string, history: ChatCompletionMessageParam[]): Promise<string[]> {
    const response = await createGroqClient().chat.completions.create({
        model: LEXA_CHAT_MODEL, reasoning_effort: 'none', temperature: 0, max_tokens: 200,
        messages: [
            { role: 'system', content: 'Resolve references in the last question using the conversation. Return a JSON array with up to three short standalone document searches in German and English, most relevant first. Preserve specific names and identifiers.' },
            ...history, { role: 'user', content: question },
        ],
    });
    const parsed: unknown = JSON.parse(response.choices[0]?.message.content ?? '[]');
    return Array.isArray(parsed) ? [...new Set(parsed.filter((s): s is string => typeof s === 'string' && !!s.trim()))].slice(0, 3) : [];
}

export async function getRelevantSections(question: string, event: H3Event, history: ChatCompletionMessageParam[] = []): Promise<SearchResult[]> {
    const index = await getSearchIndex(event);
    const lookup = (query: string) => processSearchResults(index, searchTerms(query).join(' '));
    const definition = /\b(was ist|was sind|was bedeutet|what is|what are|what does|define)\b/i.test(question);
    const original = lookup(question);
    const local = selectPassages(mergeRankings([original]), [question], definition);
    const refersBack = history.length > 0 && /\b(es|das|sie|ihn|ihnen|diese\w*|dabei|davon|damit|dann|it|its|they|them|that|those|these)\b/i.test(question);
    let sections = local.sections;
    if (!local.confident || refersBack) {
        let queries: string[] = [];
        try {
            queries = await expandQuestion(question, history);
        } catch (error) {
            console.warn('Query expansion unavailable:', error instanceof Error ? error.name : 'unknown error');
        }
        const lists = [original, ...queries.map(lookup)];
        let semantic: SearchResult[] = [];
        try {
            semantic = await searchVectors(queries[0] ?? question, index);
        } catch (error) {
            console.warn('Vector search unavailable:', error instanceof Error ? error.name : 'unknown error');
        }
        const selected = selectPassages(mergeRankings([...lists, semantic]), [...queries, question], definition);
        sections = selected.confident || semantic.length ? selected.sections : [];
    }
    return sections.map(section => ({ ...section, url: '/' + section.id }));
}
