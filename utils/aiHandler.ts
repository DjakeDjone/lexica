import { useStorage } from '@vueuse/core';
import type { SearchResult } from '~/server/utils/search';

export type ChatMessage = {
    role: 'user' | 'system' | 'assistant';
    content: string;
    sources?: { title: string; url: string }[];
    thinking?: string;
    error?: string;
    type?: 'chat' | 'test';
    testData?: any;
    userAnswers?: any;
    grading?: any;
};

export type Chat = {
    id: string;
    name: string;
    messages: ChatMessage[];
    createdAt: number;
    updatedAt: number;
};

export const useAiHandler = () => {
    const status = ref({
        error: null as string | null,
        loading: false,
    });
    const history = ref<ChatMessage[]>([]);
    const chats = useStorage<Chat[]>("chat-history", []);
    const currentChatId = ref<string | null>(null);

    const llmHistory = (h: ChatMessage[]) => {
        return h.slice(-6).map(msg => ({
            role: msg.role,
            content: msg.content.length > 1000 ? msg.content.slice(0, 997) + '...' : msg.content,
        }));
    }

    const generateChatName = (firstMessage: string): string => {
        const maxLength = 50;
        const name = firstMessage.trim().slice(0, maxLength);
        return name.length < firstMessage.trim().length ? `${name}...` : name;
    }

    const createNewChat = () => {
        const newChat: Chat = {
            id: Date.now().toString(),
            name: 'New Chat',
            messages: [],
            createdAt: Date.now(),
            updatedAt: Date.now(),
        };
        chats.value.unshift(newChat);
        currentChatId.value = newChat.id;
        history.value = [];
        return newChat.id;
    }

    const loadChat = (chatId: string) => {
        const chat = chats.value.find(c => c.id === chatId);
        if (chat) {
            currentChatId.value = chatId;
            history.value = [...chat.messages];
        }
    }

    const saveCurrentChat = () => {
        if (!currentChatId.value) return;
        
        const chatIndex = chats.value.findIndex(c => c.id === currentChatId.value);
        if (chatIndex !== -1) {
            const chat = chats.value[chatIndex];
            if (!chat) return;
            
            chat.messages = [...history.value];
            chat.updatedAt = Date.now();
            
            // Update chat name based on first user message if it's still "New Chat"
            if (chat.name === 'New Chat' && history.value.length > 0) {
                const firstUserMessage = history.value.find(msg => msg.role === 'user');
                if (firstUserMessage) {
                    chat.name = generateChatName(firstUserMessage.content);
                }
            }
        }
    }

    const deleteChat = (chatId: string) => {
        const index = chats.value.findIndex(c => c.id === chatId);
        if (index !== -1) {
            chats.value.splice(index, 1);
            if (currentChatId.value === chatId) {
                if (chats.value.length > 0) {
                    const firstChat = chats.value[0];
                    if (firstChat) {
                        loadChat(firstChat.id);
                    }
                } else {
                    createNewChat();
                }
            }
        }
    }

    const clearHistory = () => {
        createNewChat();
    }

    // Initialize with a new chat if no chats exist
    if (chats.value.length === 0) {
        createNewChat();
    } else if (!currentChatId.value) {
        // Load the most recent chat
        const firstChat = chats.value[0];
        if (firstChat) {
            loadChat(firstChat.id);
        }
    }

    const askAi = async (question: string, selectedContext: SearchResult[], useTools: boolean = false, model?: string, action: 'chat' | 'generate_test' | 'grade_test' = 'chat', extraBody: any = {}) => {
        if (status.value.loading) return;
        status.value.error = null;
        status.value.loading = true;

        // Create new chat if none exists
        if (!currentChatId.value) {
            createNewChat();
        }

        const previousMessages = llmHistory(history.value.filter(msg => !msg.error && msg.content));
        let reply: ChatMessage | undefined;
        if (action === 'chat') {
             history.value.push({ role: 'user', content: question });
        } else if (action === 'generate_test') {
             history.value.push({ role: 'user', content: question.trim() || "Generate a test based on the context." });
        } else if (action === 'grade_test') {
             // User submitted answers, maybe we don't need a separate user message or just a confirmation
             history.value.push({ role: 'user', content: "Submitted test answers." });
        }

        try {
            const response = await fetch(`/api/ai`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: action === 'chat' ? 'application/x-ndjson' : 'application/json',

                },
                body: JSON.stringify({
                    question,
                    history: previousMessages,
                    context: selectedContext.length > 0 ? selectedContext.map(c => c.id) : undefined,
                    withoutContext: !useTools && selectedContext.length === 0,
                    useTools,
                    model,
                    action,
                    ...extraBody
                })

            });

            if (!response.ok) {
                 const payload = await response.json().catch(() => null);
                 const message = payload?.statusMessage || payload?.message || `Error: ${response.status} ${response.statusText}`;
                 throw new Error(message);
            }

            if (action === 'generate_test') {
                const data = await response.json();
                history.value.push({
                    role: 'assistant',
                    content: 'Test Generated',
                    type: 'test',
                    testData: data.test,
                    sources: data.relevantSections
                });
                saveCurrentChat();
                status.value.loading = false;
                return;
            }

            if (action === 'grade_test') {
                const data = await response.json();
                history.value.push({
                    role: 'assistant',
                    content: 'Test Results',
                    type: 'test',
                    testData: extraBody.questions,
                    userAnswers: extraBody.answers,
                    grading: data
                });
                saveCurrentChat();
                status.value.loading = false;
                return;
            }

            if (!response.body) {
                throw new Error(`Error: No response body`);
            }
            history.value.push({ role: 'assistant', content: '' });
            reply = history.value[history.value.length - 1]!;
            const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
            let buffer = '';
            let complete = false;
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += value;
                const lines = buffer.split('\n');
                buffer = lines.pop()!;
                for (const line of lines) {
                    const frame = JSON.parse(line);
                    if (frame.sources) reply.sources = frame.sources;
                    if (frame.content) reply.content += frame.content;
                    if (frame.done === true) complete = true;
                }
            }
            if (!complete || !reply.content.trim()) {
                throw new Error('The reply was interrupted. Please try again.');
            }

            // Save the chat after completion
            saveCurrentChat();

        } catch (error: any) {
            console.error("Error in askAi:", error);
            status.value.error = reply ? 'The reply was interrupted. Please try again.'
                : error.message || 'An error occurred while communicating with the AI.';
            if (reply) {
                reply.error = status.value.error!;
                saveCurrentChat();
            }
        } finally {
            status.value.loading = false;
        }
    };

    return {
        status,
        history,
        chats,
        currentChatId,
        askAi,
        clearHistory,
        createNewChat,
        loadChat,
        deleteChat,
        saveCurrentChat,
    };
}