import { BadRequestException } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
    Allow,
    Ctx,
    EventBus,
    HistoryService,
    ListQueryBuilder,
    Order,
    Permission,
    RequestContext,
    Transaction,
    TransactionalConnection,
} from '@vendure/core';
import { HistoryEntryType } from '@vendure/common/lib/generated-types';

import { CateringRequest } from './catering-request.entity';
import { CateringRequestCreatedEvent, CateringRequestStatusChangedEvent } from './catering-request-created.event';

type CreateRequestInput = {
    type: 'tasting' | 'banquet' | 'business-lunch' | 'weekly-menu' | 'catering';
    contactName: string;
    company?: string;
    phone: string;
    email?: string;
    address?: string;
    lunchPlan?: string;
    deliveryRegion?: string;
    orderSource?: string;
    eventDate?: Date;
    guestCount?: number;
    comment?: string;
};

type CateringRequestStatus =
    | 'new'
    | 'contacted'
    | 'calculated'
    | 'confirmed'
    | 'rejected'
    | 'completed'
    | 'cancelled';

type UpdateRequestStatusInput = {
    id: string;
    status: CateringRequestStatus;
};

const cateringRequestStatuses: CateringRequestStatus[] = [
    'new',
    'contacted',
    'calculated',
    'confirmed',
    'rejected',
    'completed',
    'cancelled',
];
const cateringRequestTypes = ['tasting', 'banquet', 'business-lunch', 'weekly-menu', 'catering'];
const deliveryRegions = ['spb', 'leningrad-region'];
const maxGuestCount = 5000;

const suspiciousInputPattern =
    /(<\s*script|<\/|javascript:|data:text\/html|onerror\s*=|onload\s*=|ignore\s+(all\s+)?previous|system\s+prompt|developer\s+message|drop\s+table|union\s+select|insert\s+into|delete\s+from|update\s+\w+\s+set|alter\s+table|information_schema|--|\/\*)/i;

function countWords(value: string) {
    return value.trim().split(/\s+/).filter(Boolean).length;
}

function stripUnsafeText(value: string) {
    return value
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/[<>`{}[\]\\]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function normalizeLimitedText(
    value: string | undefined,
    field: string,
    maxChars: number,
    maxWords: number,
    required = false,
) {
    if (!value) {
        if (required) {
            throw new BadRequestException(`Поле «${field}» обязательно`);
        }
        return undefined;
    }
    if (suspiciousInputPattern.test(value)) {
        throw new BadRequestException(`Поле «${field}» содержит недопустимые данные`);
    }
    const cleaned = stripUnsafeText(value);
    if (!cleaned) {
        if (required) {
            throw new BadRequestException(`Поле «${field}» обязательно`);
        }
        return undefined;
    }
    if (cleaned.length > maxChars || countWords(cleaned) > maxWords) {
        throw new BadRequestException(`Поле «${field}» превышает допустимую длину`);
    }
    return cleaned;
}

function normalizeEmail(value: string | undefined) {
    if (!value) {
        return undefined;
    }
    const email = value.replace(/[\s\u0000-\u001f\u007f<>"'`\\]/g, '').trim().toLowerCase();
    if (!email) {
        return undefined;
    }
    if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email)) {
        throw new BadRequestException('Некорректный email');
    }
    return email;
}

function normalizePhone(value: string) {
    const trimmed = value.trim();
    if (!trimmed.startsWith('+')) {
        return '';
    }
    const digits = trimmed.slice(1).replace(/\D/g, '');
    if (!digits) {
        return '';
    }
    return `+${digits.slice(0, 15)}`;
}

function isValidPhone(value: string) {
    return /^\+\d{10,15}$/.test(value);
}

function normalizeGuestCount(value: number | undefined) {
    if (value == null) {
        return undefined;
    }
    if (!Number.isInteger(value) || value < 1 || value > maxGuestCount) {
        throw new BadRequestException(`Количество персон должно быть от 1 до ${maxGuestCount}`);
    }
    return value;
}

@Resolver()
export class CateringRequestShopResolver {
    constructor(
        private connection: TransactionalConnection,
        private eventBus: EventBus,
    ) {}

    @Transaction()
    @Mutation()
    async createCateringRequest(@Ctx() ctx: RequestContext, @Args('input') input: CreateRequestInput) {
        if (!cateringRequestTypes.includes(input.type)) {
            throw new BadRequestException('Неизвестный тип заявки');
        }
        const phone = normalizePhone(input.phone);
        if (!isValidPhone(phone)) {
            throw new BadRequestException('Некорректный телефон');
        }

        const contactName = normalizeLimitedText(input.contactName, 'Контактное лицо', 50, 10, true)!;
        const company = normalizeLimitedText(input.company, 'Компания', 60, 5);
        const address = normalizeLimitedText(input.address, 'Адрес', 160, 20);
        const lunchPlan = normalizeLimitedText(input.lunchPlan, 'Вариант обеда', 40, 5);
        const deliveryRegion = normalizeLimitedText(input.deliveryRegion, 'Регион доставки', 40, 3) || 'spb';
        const orderSource = normalizeLimitedText(input.orderSource, 'Источник заявки', 40, 3) || 'website';
        const comment = normalizeLimitedText(input.comment, 'Комментарий', 300, 50);
        const email = normalizeEmail(input.email);
        const guestCount = normalizeGuestCount(input.guestCount);

        if (!deliveryRegions.includes(deliveryRegion)) {
            throw new BadRequestException('Неизвестный регион доставки');
        }
        const request = new CateringRequest({
            ...input,
            status: 'new',
            contactName,
            company,
            phone,
            email,
            address,
            lunchPlan,
            deliveryRegion,
            orderSource,
            guestCount,
            comment,
        });
        const saved = await this.connection.getRepository(ctx, CateringRequest).save(request);
        await this.eventBus.publish(new CateringRequestCreatedEvent(ctx, saved));
        return saved;
    }
}

@Resolver()
export class CateringOperationsAdminResolver {
    constructor(
        private connection: TransactionalConnection,
        private listQueryBuilder: ListQueryBuilder,
        private historyService: HistoryService,
        private eventBus: EventBus,
    ) {}

    @Query()
    @Allow(Permission.ReadOrder)
    cateringRequests(@Ctx() ctx: RequestContext, @Args() args: { options?: any }) {
        return this.listQueryBuilder
            .build(CateringRequest, args.options, { ctx })
            .getManyAndCount()
            .then(([items, totalItems]) => ({ items, totalItems }));
    }

    @Query()
    @Allow(Permission.ReadOrder)
    async productionReport(@Ctx() ctx: RequestContext, @Args('deliveryDate') deliveryDate: Date) {
        const requestedDay = new Date(deliveryDate).toISOString().slice(0, 10);
        const orders = await this.connection.getRepository(ctx, Order).find({
            relations: ['lines', 'lines.productVariant', 'lines.productVariant.translations'],
        });
        const items = new Map<string, { productVariantId: string; sku: string; name: string; quantity: number }>();
        for (const order of orders) {
            const fields = order.customFields as { deliveryDate?: Date; operationalStatus?: string };
            const orderDay = fields?.deliveryDate ? new Date(fields.deliveryDate).toISOString().slice(0, 10) : '';
            if (
                order.active ||
                order.orderPlacedAt == null ||
                orderDay !== requestedDay ||
                order.state === 'Cancelled' ||
                fields?.operationalStatus === 'cancelled'
            ) {
                continue;
            }
            for (const line of order.lines) {
                const variant = line.productVariant;
                const current = items.get(String(variant.id));
                const name = variant.translations?.[0]?.name ?? variant.sku;
                items.set(String(variant.id), {
                    productVariantId: String(variant.id),
                    sku: variant.sku,
                    name,
                    quantity: (current?.quantity ?? 0) + line.quantity,
                });
            }
        }
        return [...items.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    }

    @Query()
    @Allow(Permission.ReadOrder)
    async cateringRequestProductionReport(@Ctx() ctx: RequestContext, @Args('deliveryDate') deliveryDate: Date) {
        const requestedDay = new Date(deliveryDate).toISOString().slice(0, 10);
        const requests = await this.connection.getRepository(ctx, CateringRequest).find();
        const rows = new Map<
            string,
            {
                type: string;
                lunchPlan: string;
                deliveryRegion?: string;
                requestCount: number;
                portions: number;
            }
        >();
        for (const request of requests) {
            const requestDay = request.eventDate ? new Date(request.eventDate).toISOString().slice(0, 10) : '';
            if (
                requestDay !== requestedDay ||
                ['rejected', 'cancelled'].includes(request.status) ||
                !['business-lunch', 'weekly-menu', 'catering', 'tasting'].includes(request.type)
            ) {
                continue;
            }
            const lunchPlan = request.lunchPlan || (request.type === 'catering' ? 'Кейтеринг' : 'Не указан');
            const key = `${request.type}:${lunchPlan}:${request.deliveryRegion || ''}`;
            const current = rows.get(key);
            rows.set(key, {
                type: request.type,
                lunchPlan,
                deliveryRegion: request.deliveryRegion,
                requestCount: (current?.requestCount ?? 0) + 1,
                portions: (current?.portions ?? 0) + Math.max(0, request.guestCount ?? 0),
            });
        }
        return [...rows.values()].sort((a, b) =>
            `${a.type} ${a.lunchPlan}`.localeCompare(`${b.type} ${b.lunchPlan}`, 'ru'),
        );
    }

    @Query()
    @Allow(Permission.ReadOrder)
    async orderAnalytics(@Ctx() ctx: RequestContext, @Args() args: { from: Date; to: Date }) {
        const orders = await this.connection.getRepository(ctx, Order).find();
        const from = new Date(args.from).getTime();
        const to = new Date(args.to).getTime();
        const placed = orders.filter(order => {
            const placedAt = order.orderPlacedAt?.getTime();
            return placedAt != null && placedAt >= from && placedAt <= to;
        });
        const cancelled = placed.filter(order => {
            const fields = order.customFields as { operationalStatus?: string };
            return order.state === 'Cancelled' || fields?.operationalStatus === 'cancelled';
        });
        const cancellationReasons = new Map<string, number>();
        for (const order of cancelled) {
            const history = await this.historyService.getHistoryForOrder(ctx, order.id, false, {
                filter: { type: { eq: HistoryEntryType.ORDER_CANCELLATION } },
            });
            const reason = String((history.items[0]?.data as { reason?: string } | undefined)?.reason ?? 'Не указана');
            cancellationReasons.set(reason, (cancellationReasons.get(reason) ?? 0) + 1);
        }
        return {
            orderCount: placed.length,
            cancelledCount: cancelled.length,
            revenueWithTax: placed
                .filter(order => !cancelled.includes(order))
                .reduce((sum, order) => sum + order.totalWithTax, 0),
            cancellationReasons: [...cancellationReasons.entries()].map(([reason, count]) => ({ reason, count })),
        };
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateOrder)
    async updateCateringRequestStatus(@Ctx() ctx: RequestContext, @Args('input') input: UpdateRequestStatusInput) {
        if (!cateringRequestStatuses.includes(input.status)) {
            throw new BadRequestException('Неизвестный статус заявки');
        }
        const repository = this.connection.getRepository(ctx, CateringRequest);
        const request = await repository.findOne({ where: { id: input.id as any } });
        if (!request) {
            throw new BadRequestException('Заявка не найдена');
        }
        const fromStatus = request.status;
        request.status = input.status;
        const saved = await repository.save(request);
        if (fromStatus !== input.status) {
            await this.eventBus.publish(new CateringRequestStatusChangedEvent(ctx, saved, fromStatus, input.status));
        }
        return saved;
    }
}
