import { PluginCommonModule, VendurePlugin } from '@vendure/core';

import { adminApiExtensions, shopApiExtensions } from './api-extensions';
import { CateringOperationsAdminResolver, CateringRequestShopResolver } from './catering-operations.resolver';
import { CateringRequest } from './catering-request.entity';

@VendurePlugin({
    imports: [PluginCommonModule],
    entities: [CateringRequest],
    shopApiExtensions: {
        schema: shopApiExtensions,
        resolvers: [CateringRequestShopResolver],
    },
    adminApiExtensions: {
        schema: adminApiExtensions,
        resolvers: [CateringOperationsAdminResolver],
    },
    dashboard: './dashboard/index.tsx',
})
export class CateringOperationsPlugin {}
