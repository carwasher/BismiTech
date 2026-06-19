import { EmailEventListener } from '@vendure/email-plugin';
import {
    EntityHydrator,
    GlobalSettingsService,
    HistoryService,
    OrderStateTransitionEvent,
    UserService,
} from '@vendure/core';
import { HistoryEntryType, SortOrder } from '@vendure/common/lib/generated-types';
import {
    CateringRequestCreatedEvent,
    CateringRequestStatusChangedEvent,
} from './catering-operations/catering-request-created.event';

const stateLabels: Record<string, string> = {
    AddingItems: 'создан на сайте',
    ArrangingPayment: 'передан менеджеру',
    PaymentAuthorized: 'счет/оплата подтверждены',
    PaymentSettled: 'оплачен',
    PartiallyShipped: 'частично доставляется',
    Shipped: 'доставляется',
    PartiallyDelivered: 'частично выполнен',
    Delivered: 'выполнен',
    Modifying: 'изменяется',
    ArrangingAdditionalPayment: 'ожидает доплаты',
    Cancelled: 'отменен',
};

const requestStatusLabels: Record<string, string> = {
    new: 'новая',
    contacted: 'связались',
    calculated: 'расчет подготовлен',
    confirmed: 'подтверждена',
    rejected: 'отклонена',
    completed: 'завершена',
    cancelled: 'отменена',
};

const requestTypeLabels: Record<string, string> = {
    'business-lunch': 'бизнес-ланчи',
    'weekly-menu': 'меню на неделю',
    catering: 'кейтеринг',
    tasting: 'дегустация',
    banquet: 'кейтеринг',
};

function notificationEmailFrom(settings: Awaited<ReturnType<GlobalSettingsService['getSettings']>>) {
    return (
        (settings.customFields as { notificationEmail?: string } | undefined)?.notificationEmail ??
        process.env.ADMIN_NOTIFICATION_EMAIL ??
        ''
    );
}

function transitionLabel(fromState: string, toState: string) {
    const from = stateLabels[fromState] ?? fromState;
    const to = stateLabels[toState] ?? toState;
    return `${from} -> ${to}`;
}

export const adminNewOrderNotificationHandler = new EmailEventListener('admin-new-order-notification')
    .on(OrderStateTransitionEvent)
    .filter(event => event.toState !== 'AddingItems')
    .loadData(async ({ event, injector }) => {
        const settingsService = injector.get(GlobalSettingsService);
        const entityHydrator = injector.get(EntityHydrator);
        const userService = injector.get(UserService);
        const historyService = injector.get(HistoryService);
        const settings = await settingsService.getSettings(event.ctx);
        await entityHydrator.hydrate(event.ctx, event.order, {
            relations: ['customer', 'lines', 'lines.productVariant', 'shippingLines.shippingMethod'],
        });
        const notificationEmail = notificationEmailFrom(settings);
        if (!notificationEmail) {
            throw new Error('Email для уведомлений не настроен');
        }
        const user = event.ctx.activeUserId ? await userService.getUserById(event.ctx, event.ctx.activeUserId) : undefined;
        const actorIdentifier = user?.identifier ?? (event.ctx.apiType === 'shop' ? 'site/customer' : 'system');
        const cancellationHistory =
            event.toState === 'Cancelled'
                ? await historyService.getHistoryForOrder(event.ctx, event.order.id, false, {
                      filter: { type: { eq: HistoryEntryType.ORDER_CANCELLATION } },
                      sort: { createdAt: SortOrder.DESC },
                      take: 1,
                  })
                : undefined;
        const cancellationReason = String(
            (cancellationHistory?.items[0]?.data as { reason?: string } | undefined)?.reason ?? '',
        );
        return {
            notificationEmail,
            actorIdentifier,
            fromState: event.fromState,
            toState: event.toState,
            transitionLabel: transitionLabel(event.fromState, event.toState),
            cancellationReason,
        };
    })
    .setRecipient(event => event.data.notificationEmail)
    .setFrom('{{ fromAddress }}')
    .setSubject('Заказ #{{ order.code }}: {{ transitionLabel }}')
    .setTemplateVars(event => ({
        order: event.order,
        actorIdentifier: event.data.actorIdentifier,
        fromState: event.data.fromState,
        toState: event.data.toState,
        transitionLabel: event.data.transitionLabel,
        cancellationReason: event.data.cancellationReason,
    }));

export const adminNewCateringRequestNotificationHandler = new EmailEventListener('admin-new-catering-request-notification')
    .on(CateringRequestCreatedEvent)
    .loadData(async ({ event, injector }) => {
        const settings = await injector.get(GlobalSettingsService).getSettings(event.ctx);
        const notificationEmail = notificationEmailFrom(settings);
        if (!notificationEmail) {
            throw new Error('Email для уведомлений не настроен');
        }
        return { notificationEmail, requestTypeLabel: requestTypeLabels[event.request.type] ?? event.request.type };
    })
    .setRecipient(event => event.data.notificationEmail)
    .setFrom('{{ fromAddress }}')
    .setSubject('Новая заявка: {{ requestTypeLabel }}')
    .setTemplateVars(event => ({ request: event.request, requestTypeLabel: event.data.requestTypeLabel }));

export const adminCateringRequestStatusNotificationHandler = new EmailEventListener(
    'admin-catering-request-status-notification',
)
    .on(CateringRequestStatusChangedEvent)
    .loadData(async ({ event, injector }) => {
        const settings = await injector.get(GlobalSettingsService).getSettings(event.ctx);
        const notificationEmail = notificationEmailFrom(settings);
        if (!notificationEmail) {
            throw new Error('Email для уведомлений не настроен');
        }
        const user = event.ctx.activeUserId
            ? await injector.get(UserService).getUserById(event.ctx, event.ctx.activeUserId)
            : undefined;
        return {
            notificationEmail,
            actorIdentifier: user?.identifier ?? 'system',
            fromStatusLabel: requestStatusLabels[event.fromStatus] ?? event.fromStatus,
            toStatusLabel: requestStatusLabels[event.toStatus] ?? event.toStatus,
        };
    })
    .setRecipient(event => event.data.notificationEmail)
    .setFrom('{{ fromAddress }}')
    .setSubject('Заявка #{{ request.id }}: {{ fromStatusLabel }} -> {{ toStatusLabel }}')
    .setTemplateVars(event => ({
        request: event.request,
        actorIdentifier: event.data.actorIdentifier,
        fromStatusLabel: event.data.fromStatusLabel,
        toStatusLabel: event.data.toStatusLabel,
    }));
