import { LanguageCode } from '@vendure/common/lib/generated-types';
import { vendureDashboardPlugin } from '@vendure/dashboard/vite';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(__dirname, '../..');
const vendureConfigPath = path.resolve(__dirname, './dev-config.ts');

export default defineConfig({
    base: '/dashboard/',
    build: {
        outDir: path.resolve(__dirname, './dist'),
        emptyOutDir: true,
    },
    plugins: [
        vendureDashboardPlugin({
            vendureConfigPath: pathToFileURL(vendureConfigPath),
            pathAdapter: {
                sourceRoot: workspaceRoot,
                getCompiledConfigPath: ({ outputPath }) =>
                    path.join(outputPath, 'packages/dev-server/dev-config.ts'),
            },
            api: {
                host: 'auto',
                port: Number(process.env.API_PORT) || 3000,
            },
            i18n: {
                defaultLanguage: LanguageCode.ru,
                defaultLocale: 'RU',
                availableLanguages: [LanguageCode.ru],
                availableLocales: ['RU'],
            },
            gqlOutputPath: path.resolve(__dirname, './graphql/'),
        }),
    ],
});
