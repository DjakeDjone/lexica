export type SuggestionTopic = {
    sources: { path: string; title: string }[];
    rag: string;
    test?: string;
};

const networkNotes = { path: '/school/nscs/28_5_24_nscs_test', title: 'Network protocols' };

export const suggestions: Record<'technical' | 'school' | 'linux', SuggestionTopic[]> = {
    technical: [
        {
            sources: [networkNotes],
            rag: 'What is TCP?',
            test: 'Test my knowledge on TCP',
        },
        {
            sources: [networkNotes, { path: '/school/nscs_theorie/firewall_proxy', title: 'HTTPS and proxies' }],
            rag: 'Explain the difference between HTTP and HTTPS',
            test: 'Quiz me on HTTP vs HTTPS',
        },
        {
            sources: [{ path: '/school/dbi/db_allgemeines', title: 'Database Basics' }],
            rag: 'Explain the 3-Schema database architecture',
        },
    ],
    school: [
        {
            sources: [{ path: '/school/deutsch/ursula_poznsnski', title: 'Ursula Poznanski' }],
            rag: 'Who was Ursula Poznanski?',
            test: 'Test my knowledge on Ursula Poznanski',
        },
        {
            sources: [{ path: '/school/deutsch/krimi_vs_detektivroman', title: 'Krimi vs Detektivroman' }],
            rag: 'How does a detective story fit into crime fiction?',
            test: 'Quiz me on crime fiction and detective stories',
        },
        {
            sources: [{ path: '/school/deutsch/rethorische-stilmittel', title: 'Rhetorical Devices' }],
            rag: 'What are rhetorical devices?',
        },
    ],
    linux: [
        {
            sources: [{ path: '/dev/linux/garuda', title: 'Garuda Linux' }],
            rag: 'How do I install software on Garuda Linux?',
            test: 'Test my knowledge on installing software on Garuda Linux',
        },
        {
            sources: [{ path: '/school/dsai/nixos', title: 'Python on NixOS' }],
            rag: 'How do I install python on NixOS?',
            test: 'Quiz me on installing Python on NixOS',
        },
        {
            sources: [{ path: '/dev/linux/ubuntu', title: 'Ubuntu' }],
            rag: 'How do I install the fish shell on Ubuntu?',
        },
    ],
};
