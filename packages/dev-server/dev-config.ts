/* eslint-disable no-console */
import { OnApplicationBootstrap } from '@nestjs/common';
import { AdminUiPlugin } from '@vendure/admin-ui-plugin';
import { AssetServerPlugin } from '@vendure/asset-server-plugin';
import { LanguageCode } from '@vendure/common/lib/generated-types';
import { ADMIN_API_PATH, API_PORT, SHOP_API_PATH } from '@vendure/common/lib/shared-constants';
import {
    DefaultJobQueuePlugin,
    DefaultLogger,
    DefaultSchedulerPlugin,
    DefaultSearchPlugin,
    dummyPaymentHandler,
    LogLevel,
    PluginCommonModule,
    PaymentMethod,
    RequestContextService,
    SettingsStoreScopes,
    SettingsStoreService,
    TaxRate,
    TransactionalConnection,
    VendureConfig,
    VendurePlugin,
} from '@vendure/core';
import { DashboardPlugin } from '@vendure/dashboard/plugin';
import { defaultEmailHandlers, EmailPlugin, FileBasedTemplateLoader } from '@vendure/email-plugin';
import { NodemailerEmailSender } from '@vendure/email-plugin/lib/src/sender/nodemailer-email-sender';
import { EmailDetails, EmailTransportOptions } from '@vendure/email-plugin/lib/src/types';
import { GraphiqlPlugin } from '@vendure/graphiql-plugin';
import { TelemetryPlugin } from '@vendure/telemetry-plugin';
import 'dotenv/config';
import { mkdir, writeFile } from 'fs/promises';
import { createRequire } from 'module';
import path from 'path';
import { DataSourceOptions } from 'typeorm';
// import { FieldTestPlugin } from './test-plugins/field-test/field-test-plugin';
import {
    adminCateringRequestStatusNotificationHandler,
    adminNewCateringRequestNotificationHandler,
    adminNewOrderNotificationHandler,
} from './catering-email-handlers';
import { CateringOperationsPlugin } from './catering-operations/catering-operations.plugin';

const IS_INSTRUMENTED = process.env.IS_INSTRUMENTED === 'true';
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const IS_COMPILED_BACKEND = process.env.COMPILED_BACKEND === '1';
const SERVER_ROOT = IS_COMPILED_BACKEND ? path.resolve(__dirname, '..') : __dirname;
const requireFromConfig = createRequire(__filename);

function packageRoot(packageJsonPath: string) {
    return path.dirname(requireFromConfig.resolve(packageJsonPath));
}

function requiredProductionEnv(name: string) {
    const value = process.env[name];
    if (IS_PRODUCTION && !value) {
        throw new Error(`${name} must be set in production`);
    }
    return value;
}

const corsOrigin = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map(origin => origin.trim()).filter(Boolean)
    : true;

if (IS_PRODUCTION) {
    requiredProductionEnv('SMTP_HOST');
    requiredProductionEnv('SMTP_USER');
    requiredProductionEnv('SMTP_PASSWORD');
    requiredProductionEnv('SMTP_FROM');
}

class CateringEmailSender extends NodemailerEmailSender {
    async send(email: EmailDetails, options: EmailTransportOptions) {
        if (options.type !== 'file') {
            return super.send(email, options);
        }
        await mkdir(options.outputPath, { recursive: true });
        const safeName = `${new Date().toISOString()}_${email.recipient}_${email.subject}`
            .toLowerCase()
            .replace(/[^a-z0-9а-яё._-]+/gi, '_')
            .replace(/^_+|_+$/g, '');
        const filePath = path.join(options.outputPath, `${safeName}.json`);
        await writeFile(
            filePath,
            JSON.stringify(
                {
                    date: new Date().toLocaleString('ru-RU', { hour12: false }),
                    from: email.from,
                    recipient: email.recipient,
                    subject: email.subject,
                    body: email.body,
                    cc: email.cc,
                    bcc: email.bcc,
                    replyTo: email.replyTo,
                },
                null,
                2,
            ),
        );
        console.log(`Wrote dev email to ${filePath}`);
    }
}

@VendurePlugin({
    imports: [PluginCommonModule],
    configuration: config => {
        config.settingsStoreFields = {
            ...config.settingsStoreFields,
            ReadonlyTest: [
                { name: 'buildVersion', readonly: true },
                { name: 'buildMeta', readonly: true },
            ],
        };
        return config;
    },
})
class ReadonlySettingsTestPlugin implements OnApplicationBootstrap {
    constructor(
        private settingsStoreService: SettingsStoreService,
        private requestContextService: RequestContextService,
        private connection: TransactionalConnection,
    ) {}
    async onApplicationBootstrap() {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        await this.settingsStoreService.set(ctx, 'ReadonlyTest.buildVersion', 'v3.5.2' as any);
        await this.settingsStoreService.set(ctx, 'ReadonlyTest.buildMeta', {
            buildDate: '2026-03-06',
            commit: 'd0384f3ed',
            features: ['settings-store-ui', 'option-groups'],
        });
        await this.connection.rawConnection
            .getRepository(TaxRate)
            .createQueryBuilder()
            .update()
            .set({ name: 'НДС 22%', value: 22 })
            .where('name = :name', { name: 'НДС 20%' })
            .execute();
        await this.connection.rawConnection
            .getRepository(PaymentMethod)
            .createQueryBuilder()
            .update()
            .set({ code: 'invoice-payment' })
            .where('code = :code', { code: 'оплата-по-счету' })
            .execute();
    }
}

/**
 * Config settings used during development
 */
export const devConfig: VendureConfig = {
    defaultLanguageCode: LanguageCode.ru,
    apiOptions: {
        port: Number(process.env.API_PORT) || API_PORT,
        adminApiPath: ADMIN_API_PATH,
        adminApiPlayground: IS_PRODUCTION ? false : {
            settings: {
                'request.credentials': 'include',
            },
        },
        adminApiDebug: !IS_PRODUCTION,
        shopApiPath: SHOP_API_PATH,
        shopApiPlayground: IS_PRODUCTION ? false : {
            settings: {
                'request.credentials': 'include',
            },
        },
        shopApiDebug: !IS_PRODUCTION,
        introspection: !IS_PRODUCTION,
        cors: {
            origin: corsOrigin,
            credentials: true,
        },
    },
    authOptions: {
        disableAuth: false,
        tokenMethod: ['bearer', 'cookie', 'api-key'] as const,
        requireVerification: true,
        superadminCredentials: {
            identifier: process.env.SUPERADMIN_IDENTIFIER || 'superadmin',
            password: process.env.SUPERADMIN_PASSWORD || 'superadmin',
        },
        customPermissions: [],
        cookieOptions: {
            secret: requiredProductionEnv('COOKIE_SECRET') || 'abc',
            secure: IS_PRODUCTION,
            sameSite: IS_PRODUCTION ? 'lax' : undefined,
        },
    },
    dbConnectionOptions: {
        synchronize: false,
        logging: false,
        migrations: [path.join(SERVER_ROOT, `migrations/*.${IS_COMPILED_BACKEND ? 'js' : 'ts'}`)],
        ...getDbConfig(),
    },
    paymentOptions: {
        paymentMethodHandlers: [dummyPaymentHandler],
    },
    settingsStoreFields: {
        MyPlugin: [
            {
                name: 'globalVal',
            },
            {
                name: 'userVal',
                scope: SettingsStoreScopes.user,
            },
        ],
    },
    customFields: {
        GlobalSettings: [
            {
                name: 'notificationEmail',
                type: 'string',
                pattern: '^[^\\s@<>]+@[^\\s@<>]+\\.[^\\s@<>]{2,}$',
                label: [{ languageCode: LanguageCode.ru, value: 'Email для уведомлений' }],
                description: [
                    {
                        languageCode: LanguageCode.ru,
                        value: 'На этот адрес отправляются уведомления о новых заказах и заявках.',
                    },
                ],
            },
        ],
        Customer: [
            {
                name: 'legalName',
                type: 'string',
                public: true,
                label: [{ languageCode: LanguageCode.ru, value: 'Юридическое название' }],
            },
            {
                name: 'inn',
                type: 'string',
                public: true,
                pattern: '^\\d{10}(?:\\d{2})?$',
                label: [{ languageCode: LanguageCode.ru, value: 'ИНН' }],
            },
            {
                name: 'kpp',
                type: 'string',
                public: true,
                pattern: '^\\d{9}$',
                label: [{ languageCode: LanguageCode.ru, value: 'КПП' }],
            },
            {
                name: 'documentEmail',
                type: 'string',
                public: true,
                pattern: '^[^\\s@<>]+@[^\\s@<>]+\\.[^\\s@<>]{2,}$',
                label: [{ languageCode: LanguageCode.ru, value: 'Email для документов' }],
            },
        ],
        Order: [
            {
                name: 'deliveryDate',
                type: 'datetime',
                public: true,
                label: [{ languageCode: LanguageCode.ru, value: 'Дата доставки' }],
            },
            {
                name: 'deliveryInterval',
                type: 'string',
                public: true,
                label: [{ languageCode: LanguageCode.ru, value: 'Интервал доставки' }],
            },
            {
                name: 'deliveryRegion',
                type: 'string',
                public: true,
                options: [
                    { value: 'moscow', label: [{ languageCode: LanguageCode.ru, value: 'Москва' }] },
                    { value: 'moscow-region', label: [{ languageCode: LanguageCode.ru, value: 'Московская область' }] },
                    { value: 'spb', label: [{ languageCode: LanguageCode.ru, value: 'Санкт-Петербург' }] },
                    { value: 'leningrad-region', label: [{ languageCode: LanguageCode.ru, value: 'Ленинградская область' }] },
                ],
                label: [{ languageCode: LanguageCode.ru, value: 'Регион доставки' }],
            },
            {
                name: 'company',
                type: 'string',
                public: true,
                label: [{ languageCode: LanguageCode.ru, value: 'Компания' }],
            },
            {
                name: 'customerComment',
                type: 'text',
                public: true,
                label: [{ languageCode: LanguageCode.ru, value: 'Комментарий клиента' }],
            },
            {
                name: 'serviceType',
                type: 'string',
                public: true,
                options: [
                    { value: 'weekly-menu', label: [{ languageCode: LanguageCode.ru, value: 'Меню на неделю' }] },
                    { value: 'business-lunch', label: [{ languageCode: LanguageCode.ru, value: 'Бизнес-ланчи' }] },
                    { value: 'set-lunch', label: [{ languageCode: LanguageCode.ru, value: 'Комплексные обеды' }] },
                    { value: 'meal-organization', label: [{ languageCode: LanguageCode.ru, value: 'Организация питания' }] },
                    { value: 'ready-cooking', label: [{ languageCode: LanguageCode.ru, value: 'Готовая кулинария' }] },
                    { value: 'catering', label: [{ languageCode: LanguageCode.ru, value: 'Кейтеринг' }] },
                ],
                label: [{ languageCode: LanguageCode.ru, value: 'Тип услуги' }],
            },
            {
                name: 'orderSource',
                type: 'string',
                public: true,
                defaultValue: 'website',
                options: [
                    { value: 'website', label: [{ languageCode: LanguageCode.ru, value: 'Сайт' }] },
                    { value: 'phone', label: [{ languageCode: LanguageCode.ru, value: 'Телефон' }] },
                    { value: 'email', label: [{ languageCode: LanguageCode.ru, value: 'Email' }] },
                    { value: 'messenger', label: [{ languageCode: LanguageCode.ru, value: 'Мессенджер' }] },
                    { value: 'manager', label: [{ languageCode: LanguageCode.ru, value: 'Менеджер' }] },
                ],
                label: [{ languageCode: LanguageCode.ru, value: 'Источник заказа' }],
            },
            {
                name: 'responsibleManager',
                type: 'string',
                label: [{ languageCode: LanguageCode.ru, value: 'Ответственный менеджер' }],
            },
            {
                name: 'operationalStatus',
                type: 'string',
                defaultValue: 'new',
                options: [
                    { value: 'new', label: [{ languageCode: LanguageCode.ru, value: 'Новый' }] },
                    { value: 'confirmed', label: [{ languageCode: LanguageCode.ru, value: 'Подтвержден' }] },
                    { value: 'invoice-issued', label: [{ languageCode: LanguageCode.ru, value: 'Счет выставлен' }] },
                    { value: 'awaiting-payment', label: [{ languageCode: LanguageCode.ru, value: 'Ожидает оплаты' }] },
                    { value: 'paid', label: [{ languageCode: LanguageCode.ru, value: 'Оплачен' }] },
                    { value: 'cooking', label: [{ languageCode: LanguageCode.ru, value: 'Готовится' }] },
                    { value: 'delivering', label: [{ languageCode: LanguageCode.ru, value: 'Доставляется' }] },
                    { value: 'completed', label: [{ languageCode: LanguageCode.ru, value: 'Выполнен' }] },
                    { value: 'cancelled', label: [{ languageCode: LanguageCode.ru, value: 'Отменен' }] },
                ],
                label: [{ languageCode: LanguageCode.ru, value: 'Операционный статус' }],
            },
        ],
        ProductVariant: [
            {
                name: 'lunchPlanType',
                type: 'string',
                public: true,
                options: [
                    { value: 'lunch-400', label: [{ languageCode: LanguageCode.ru, value: 'Обед 400' }] },
                    { value: 'lunch-500', label: [{ languageCode: LanguageCode.ru, value: 'Обед 500' }] },
                    { value: 'lunch-600', label: [{ languageCode: LanguageCode.ru, value: 'Обед 600' }] },
                    { value: 'children', label: [{ languageCode: LanguageCode.ru, value: 'Детская порция' }] },
                    { value: 'catering', label: [{ languageCode: LanguageCode.ru, value: 'Кейтеринг' }] },
                ],
                label: [{ languageCode: LanguageCode.ru, value: 'Тип производственного варианта' }],
            },
            {
                name: 'minimumProductionBatch',
                type: 'int',
                public: true,
                min: 1,
                defaultValue: 4,
                label: [{ languageCode: LanguageCode.ru, value: 'Минимум порций для производства' }],
            },
            {
                name: 'minimumDeliveryPortions',
                type: 'int',
                public: true,
                min: 1,
                defaultValue: 4,
                label: [{ languageCode: LanguageCode.ru, value: 'Минимум порций для доставки' }],
            },
            {
                name: 'preorderDays',
                type: 'int',
                public: true,
                min: 0,
                defaultValue: 3,
                label: [{ languageCode: LanguageCode.ru, value: 'Предзаказ, дней' }],
            },
            {
                name: 'compositionSummary',
                type: 'text',
                public: true,
                label: [{ languageCode: LanguageCode.ru, value: 'Состав варианта' }],
            },
            {
                name: 'productionNotes',
                type: 'text',
                label: [{ languageCode: LanguageCode.ru, value: 'Заметки производства' }],
            },
            {
                name: 'portionWeight',
                type: 'int',
                public: true,
                label: [{ languageCode: LanguageCode.ru, value: 'Вес порции, г' }],
            },
            {
                name: 'caloriesPer100g',
                type: 'int',
                public: true,
                label: [{ languageCode: LanguageCode.ru, value: 'Ккал на 100 г' }],
            },
            {
                name: 'proteinPer100g',
                type: 'float',
                public: true,
                label: [{ languageCode: LanguageCode.ru, value: 'Белки на 100 г' }],
            },
            {
                name: 'fatPer100g',
                type: 'float',
                public: true,
                label: [{ languageCode: LanguageCode.ru, value: 'Жиры на 100 г' }],
            },
            {
                name: 'carbsPer100g',
                type: 'float',
                public: true,
                label: [{ languageCode: LanguageCode.ru, value: 'Углеводы на 100 г' }],
            },
            {
                name: 'caloriesPerPortion',
                type: 'int',
                public: true,
                label: [{ languageCode: LanguageCode.ru, value: 'Ккал на порцию' }],
            },
            {
                name: 'proteinPerPortion',
                type: 'float',
                public: true,
                label: [{ languageCode: LanguageCode.ru, value: 'Белки на порцию' }],
            },
            {
                name: 'fatPerPortion',
                type: 'float',
                public: true,
                label: [{ languageCode: LanguageCode.ru, value: 'Жиры на порцию' }],
            },
            {
                name: 'carbsPerPortion',
                type: 'float',
                public: true,
                label: [{ languageCode: LanguageCode.ru, value: 'Углеводы на порцию' }],
            },
        ],
    },
    logger: new DefaultLogger({ level: IS_PRODUCTION ? LogLevel.Info : LogLevel.Verbose }),
    importExportOptions: {
        importAssetsDir: path.join(SERVER_ROOT, 'import-assets'),
    },
    plugins: [
        // MultivendorPlugin.init({
        //     platformFeePercent: 10,
        //     platformFeeSKU: 'FEE',
        // }),
        ReadonlySettingsTestPlugin,
        CateringOperationsPlugin,
        // FieldTestPlugin,
        ...(!IS_PRODUCTION ? [GraphiqlPlugin.init()] : []),
        AssetServerPlugin.init({
            route: 'assets',
            assetUploadDir: path.join(SERVER_ROOT, 'assets'),
        }),
        DefaultSearchPlugin.init({ bufferUpdates: false, indexStockStatus: false }),
        // Enable if you need to debug the job queue
        // BullMQJobQueuePlugin.init({}),
        DefaultJobQueuePlugin.init({}),
        // JobQueueTestPlugin.init({ queueCount: 10 }),
        DefaultSchedulerPlugin.init({}),
        EmailPlugin.init({
            ...(process.env.SMTP_HOST ? {} : { devMode: true as const }),
            route: 'mailbox',
            emailSender: new CateringEmailSender(),
            handlers: [
                ...defaultEmailHandlers,
                adminNewOrderNotificationHandler,
                adminNewCateringRequestNotificationHandler,
                adminCateringRequestStatusNotificationHandler,
            ],
            templateLoader: new FileBasedTemplateLoader(path.join(packageRoot('@vendure/email-plugin/package.json'), 'templates')),
            outputPath: path.join(SERVER_ROOT, 'test-emails'),
            transport: process.env.SMTP_HOST
                ? {
                      type: 'smtp',
                      host: process.env.SMTP_HOST,
                      port: Number(process.env.SMTP_PORT) || 587,
                      secure: process.env.SMTP_SECURE === 'true',
                      auth: {
                          user: process.env.SMTP_USER,
                          pass: process.env.SMTP_PASSWORD,
                      },
                  }
                : {
                      type: 'file',
                      outputPath: path.join(SERVER_ROOT, 'test-emails'),
                  },
            globalTemplateVars: {
                fromAddress: process.env.SMTP_FROM || 'BismiTech Кейтеринг <no-reply@example.ru>',
                verifyEmailAddressUrl: 'http://localhost:4201/verify',
                passwordResetUrl: 'http://localhost:4201/reset-password',
                changeEmailAddressUrl: 'http://localhost:4201/change-email-address',
            },
        }),
        ...(IS_INSTRUMENTED ? [TelemetryPlugin.init({})] : []),
        // AdminUiPlugin.init({
        //     route: 'admin',
        //     port: 5001,
        //     adminUiConfig: {},
        //     // Un-comment to compile a custom admin ui
        //     // app: compileUiExtensions({
        //     //     outputPath: path.join(__dirname, './custom-admin-ui'),
        //     //     extensions: [
        //     //         {
        //     //             id: 'ui-extensions-library',
        //     //             extensionPath: path.join(__dirname, 'example-plugins/ui-extensions-library/ui'),
        //     //             routes: [{ route: 'ui-library', filePath: 'routes.ts' }],
        //     //             providers: ['providers.ts'],
        //     //         },
        //     //         {
        //     //             globalStyles: path.join(
        //     //                 __dirname,
        //     //                 'test-plugins/with-ui-extension/ui/custom-theme.scss',
        //     //             ),
        //     //         },
        //     //     ],
        //     //     devMode: true,
        //     // }),
        // }),
        AdminUiPlugin.init({
            route: 'admin',
            port: 5001,
            app: {
                path: path.join(packageRoot('@vendure/admin-ui-plugin/package.json'), 'lib/admin-ui/browser'),
            },
            adminUiConfig: {
                defaultLanguage: LanguageCode.ru,
                defaultLocale: 'RU',
                brand: 'BismiTech Кейтеринг',
                hideVendureBranding: true,
                cancellationReasons: [
                    'По запросу клиента',
                    'Нет оплаты',
                    'Доставка невозможна',
                    'Дубликат',
                    'Невозможно выполнить заказ',
                ],
            },
            // Un-comment to compile a custom admin ui
            // app: compileUiExtensions({
            //     outputPath: path.join(__dirname, './custom-admin-ui'),
            //     extensions: [
            //         {
            //             id: 'ui-extensions-library',
            //             extensionPath: path.join(__dirname, 'example-plugins/ui-extensions-library/ui'),
            //             routes: [{ route: 'ui-library', filePath: 'routes.ts' }],
            //             providers: ['providers.ts'],
            //         },
            //         {
            //             globalStyles: path.join(
            //                 __dirname,
            //                 'test-plugins/with-ui-extension/ui/custom-theme.scss',
            //             ),
            //         },
            //     ],
            //     devMode: true,
            // }),
        }),
        DashboardPlugin.init({
            route: 'dashboard',
            appDir: path.join(SERVER_ROOT, 'dist'),
        }),
    ],
};

function getDbConfig(): DataSourceOptions {
    const dbType = process.env.DB || 'postgres';
    switch (dbType) {
        case 'postgres':
            console.log('Using postgres connection');
            return {
                synchronize: true,
                type: 'postgres',
                host: process.env.DB_HOST || 'localhost',
                port: Number(process.env.DB_PORT) || 5432,
                username: process.env.DB_USERNAME || 'vendure',
                password: process.env.DB_PASSWORD || 'password',
                database: process.env.DB_NAME || 'vendure-dev',
                schema: process.env.DB_SCHEMA || 'public',
            };
        case 'sqlite':
            console.log('Using sqlite connection');
            return {
                synchronize: true,
                type: 'better-sqlite3',
                database: path.join(SERVER_ROOT, 'vendure.sqlite'),
            };
        case 'sqljs':
            console.log('Using sql.js connection');
            return {
                type: 'sqljs',
                autoSave: true,
                database: new Uint8Array([]),
                location: path.join(SERVER_ROOT, 'vendure.sqlite'),
            };
        case 'mysql':
        case 'mariadb':
        default:
            console.log('Using mysql connection');
            return {
                synchronize: true,
                type: 'mariadb',
                host: '127.0.0.1',
                port: 3306,
                username: 'vendure',
                password: 'password',
                database: 'vendure-dev',
            };
    }
}
