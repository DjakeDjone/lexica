<script setup lang="ts">

import { suggestions, type SuggestionTopic } from '~/utils/lexaSuggestions';
import type { SearchResult } from '~/server/utils/search';

const emit = defineEmits<{
    (e: 'update:select', value: { text: string, mode: 'test' | 'rag', context: SearchResult[] }): void;
}>();

type SuggestionCategory = keyof typeof suggestions;

const selectedCategory = ref<SuggestionCategory | null>('technical');

const selectSuggestion = (topic: SuggestionTopic, mode: 'test' | 'rag') => {
    const text = topic[mode];
    if (!text) return;
    const context = topic.sources.map(({ path, title }) => ({
        id: path, url: path, title, titles: [title], level: 1, score: 1, description: '',
    }));
    emit('update:select', { text, mode, context });
}

const sellectSuggestion = (suggestion: string) => {
    if (selectedCategory.value === suggestion) {
        selectedCategory.value = null;
    } else {
        selectedCategory.value = suggestion as SuggestionCategory;
    }
}

</script>

<template>
    <div class="py-8">
        <h1 class="text-3xl font-bold">
            Welcome to Lexa,
        </h1>
        <h2 class="text-2xl mb-6">
            the Master of my library!
        </h2>
        <div class="flex flex-wrap gap-2 mb-4">
            <button v-for="category in Object.keys(suggestions)" :key="category" class="btn rounded-full"
                :class="{ 'btn-primary': selectedCategory === category }" @click="sellectSuggestion(category);">
                {{ category.charAt(0).toUpperCase() + category.slice(1) }}
            </button>
        </div>
        <div v-if="selectedCategory" class="max-w-none">
            <!-- <h3 class="text-xl font-semibold mb-2">{{ selectedCategory.charAt(0).toUpperCase() +
                selectedCategory.slice(1) }} Suggestions</h3> -->
            <div class="flex flex-col gap-6">
                <ul class="flex flex-col gap-1 w-fit">
                    <li v-for="(suggestion, index) in suggestions[selectedCategory].filter(topic => topic.test)" :key="'test-' + index"
                        class="w-fit">
                        <button
                            class="btn btn-ghost btn-sm w-full justify-start text-start font-normal normal-case h-auto py-2"
                            @click="selectSuggestion(suggestion, 'test')">
                            <Icon name="mdi:school" class="w-4 h-4" />
                            {{ suggestion.test }}
                        </button>
                    </li>
                    <div class="w-full mx-4 my-2 border-t border-gray-200/20"></div>
                    <li v-for="(suggestion, index) in suggestions[selectedCategory]" :key="'rag-' + index"
                        class="w-fit">
                        <button class=" btn btn-ghost btn-sm w-full justify-start text-start font-normal normal-case
                            w-fit h-auto py-2" @click="selectSuggestion(suggestion, 'rag')">
                            <Icon name="mdi:robot" class="w-4 h-4" />
                            {{ suggestion.rag }}
                        </button>
                    </li>
                </ul>
            </div>
        </div>
    </div>
</template>