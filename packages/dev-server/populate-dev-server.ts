// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../core/typings.d.ts" />
import {
    bootstrap,
    Channel,
    defaultConfig,
    JobQueueService,
    Logger,
    mergeConfig,
    PaymentMethod,
    ProductVariantPrice,
    TransactionalConnection,
} from '@vendure/core';
import { CurrencyCode } from '@vendure/common/lib/generated-types';
import { populate } from '@vendure/core/cli';
import { clearAllTables, populateCustomers } from '@vendure/testing';
import path from 'path';

import { initialData } from '../core/mock-data/data-sources/initial-data';

import { devConfig } from './dev-config';

/* eslint-disable no-console */

/**
 * A CLI script which populates the dev database with deterministic random data.
 */
if (require.main === module) {
    // Running from command line
    const populateConfig = mergeConfig(
        defaultConfig,
        mergeConfig(devConfig, {
            authOptions: {
                tokenMethod: 'bearer',
                requireVerification: false,
            },
            importExportOptions: {
                importAssetsDir: path.join(__dirname, '../core/mock-data/assets'),
            },
        }),
    );
    clearAllTables(populateConfig, true)
        .then(() =>
            populate(
                () =>
                    bootstrap(populateConfig).then(async app => {
                        await app.get(JobQueueService).start();
                        return app;
                    }),
                initialData,
                path.join(__dirname, '../core/mock-data/data-sources/products.csv'),
            ),
        )
        .then(async app => {
            await useRussianCommerceDefaults(app);
            console.log('populating customers...');
            await populateCustomers(app, 10, message => Logger.error(message));
            return app.close();
        })
        .then(
            () => process.exit(0),
            err => {
                console.log(err);
                process.exit(1);
            },
        );
}

async function useRussianCommerceDefaults(app: Awaited<ReturnType<typeof bootstrap>>) {
    if (!app) {
        return;
    }
    const connection = app.get(TransactionalConnection);
    await connection.rawConnection.getRepository(Channel).update(
        { code: '__default_channel__' },
        {
            defaultCurrencyCode: CurrencyCode.RUB,
            availableCurrencyCodes: [CurrencyCode.RUB],
        },
    );
    await connection.rawConnection
        .createQueryBuilder()
        .update(ProductVariantPrice)
        .set({ currencyCode: CurrencyCode.RUB })
        .execute();
    await connection.rawConnection
        .getRepository(PaymentMethod)
        .createQueryBuilder()
        .update()
        .set({ code: 'invoice-payment' })
        .where('code = :code', { code: 'оплата-по-счету' })
        .execute();
}
