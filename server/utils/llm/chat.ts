import type { ChatCompletionMessageParam } from "groq-sdk/resources/chat/completions";
import type { H3Event } from "h3";
import type { SearchResult } from "../search";
import { openLink } from "../search";
import { getRelevantSections } from "../llm-search";
import { systemPromptWithContext, systemPromptWithoutContext } from "./prompts";
import { LEXA_CHAT_MODEL } from "./config";
import { createGroqClient, getResponseContent, sectionsToContext, truncateText } from "./shared";

const contextualizeQuery = async (
    query: string,
    history: ChatCompletionMessageParam[],
): Promise<string> => {
    if (!history || history.length === 0) return query;

    const groq = createGroqClient();

    const response = await groq.chat.completions.create({
        model: LEXA_CHAT_MODEL,
        reasoning_effort: "none",
        messages: [
            {
                role: "system",
                content:
                    `You are an AI assistant that rephrases user questions to be standalone based on the conversation history.
The user is asking a follow-up question that might refer to previous context (e.g., "What is it used for?", "How does that work?").
Your task is to rewrite the LAST user question so that it contains all necessary context from the history to be understood without the history.

Examples:
History: User: "What is HTTP?" Assistant: "HTTP is..." User: "Is it secure?"
Output: "Is HTTP secure?"

History: User: "Tell me about Nginx." Assistant: "Nginx is..." User: "How do I install it?"
Output: "How do I install Nginx?"

If the question is already standalone, output it exactly as is.
Do NOT answer the question. ONLY output the rephrased question.`,
            },
            ...history,
            { role: "user", content: `Rephrase this question: "${query}"` },
        ],
        temperature: 0.1,
        max_tokens: 200,
    });

    const rephrasedQuery = getResponseContent(response, query).trim() || query;
    console.log(
        `[Contextualization] Original: "${query}" -> Rephrased: "${rephrasedQuery}"`,
    );
    return rephrasedQuery;
};

export const askLLM = async (
    prompt: string,
    history: ChatCompletionMessageParam[] = [],
    event: H3Event,
    contextLinks?: string[],
    withoutContext?: boolean,
    aiSettings: { model?: string; useTools?: boolean } = {},
) => {
    let relevantSections: SearchResult[] = [];

    // Bound old turns and document excerpts to leave room in the provider's input budget.
    const recentHistory = history.slice(-6).map(message => typeof message.content === "string"
        ? { ...message, content: truncateText(message.content, 1000) }
        : message);
    let searchPrompt = prompt;
    if (!withoutContext && !contextLinks && history.length > 0) {
        try {
            searchPrompt = await contextualizeQuery(prompt, recentHistory);
        } catch (error) {
            console.error("Failed to contextualize query:", error);
        }
    }

    if (!withoutContext) {
        if (!contextLinks) {
            relevantSections = await getRelevantSections(searchPrompt, event);
        } else {
            for (const link of contextLinks) {
                const section = await openLink(link, event);
                if (section) {
                    relevantSections.push(section);
                } else {
                    console.warn(`Could not fetch section for link: ${link}, ${section}`);
                }
            }
        }
    }

    const excerptLength = Math.floor(12000 / Math.max(1, relevantSections.length));
    const context = sectionsToContext(relevantSections.map(section => ({
        ...section,
        content: truncateText(section.content ?? "", excerptLength),
    })));
    const promptWithContext = `
        Context:
        ${context}

        Question:
        ${prompt}
      `;

    const messages: ChatCompletionMessageParam[] = [
        {
            role: "system",
            content: withoutContext ? systemPromptWithoutContext : systemPromptWithContext,
        },
        ...recentHistory,
        {
            role: "user",
            content: withoutContext ? prompt : promptWithContext,
        },
    ];

    const model = aiSettings.model || LEXA_CHAT_MODEL;
    const groq = createGroqClient();
    const response = await groq.chat.completions.create({
        model,
        reasoning_effort: model === LEXA_CHAT_MODEL ? "none" : undefined,
        messages,
        max_completion_tokens: 4096,
        temperature: 0.1,
        top_p: 1,
        stream: true,
    });

    return {
        response,
        relevantSections: relevantSections.map((section) => {
            const { content, ...rest } = section;
            return rest;
        }),
    };
};
