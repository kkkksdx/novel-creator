import next from 'eslint-config-next';

const config = [...next, { ignores: ['.next/**', 'data/**', 'drizzle/**'] }];

export default config;
