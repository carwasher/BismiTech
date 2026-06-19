import { RequestContext, VendureEvent } from '@vendure/core';

import { CateringRequest } from './catering-request.entity';

export class CateringRequestCreatedEvent extends VendureEvent {
    constructor(
        public ctx: RequestContext,
        public request: CateringRequest,
    ) {
        super();
    }
}

export class CateringRequestStatusChangedEvent extends VendureEvent {
    constructor(
        public ctx: RequestContext,
        public request: CateringRequest,
        public fromStatus: string,
        public toStatus: string,
    ) {
        super();
    }
}
