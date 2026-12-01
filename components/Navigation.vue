<script setup lang="ts">
const props = defineProps<{ open: boolean }>()
const { data, status, execute } = useFetch('/api/navigation.json', { immediate: false })

watch(() => props.open, (open) => {
    if (open && !data.value && status.value !== 'pending') execute()
})
</script>


<template>
    <div class="nav-list">
        <slot :navItems="data" />
        <span v-if="status === 'pending'" role="status">Loading navigation…</span>
        <button v-else-if="status === 'error'" @click="execute()">Retry navigation</button>
    </div>
</template>

<style>
.nav-list {
    list-style-type: none;
}

.nav-list li {
    margin: 0.5rem 0;
}

.nav-list a {
    display: block;
    border-radius: 0.25rem;
}

.nav-list a:hover {
    text-decoration: underline;
}

/* any ul inside nav-list */
.nav-list ul {
    list-style-type: none;
    padding-left: 1rem;
}

/* first ul no padding left */
.nav-list > ul {
    padding-left: 0;
}
</style>