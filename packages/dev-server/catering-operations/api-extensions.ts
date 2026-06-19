import { gql } from 'graphql-tag';

const common = gql`
    type CateringRequest implements Node {
        id: ID!
        createdAt: DateTime!
        updatedAt: DateTime!
        type: String!
        status: String!
        contactName: String!
        company: String
        phone: String!
        email: String
        address: String
        lunchPlan: String
        deliveryRegion: String
        orderSource: String!
        eventDate: DateTime
        guestCount: Int
        comment: String
    }

    input CreateCateringRequestInput {
        type: String!
        contactName: String!
        company: String
        phone: String!
        email: String
        address: String
        lunchPlan: String
        deliveryRegion: String
        orderSource: String
        eventDate: DateTime
        guestCount: Int
        comment: String
    }

    input UpdateCateringRequestStatusInput {
        id: ID!
        status: String!
    }
`;

export const shopApiExtensions = gql`
    ${common}
    extend type Mutation {
        createCateringRequest(input: CreateCateringRequestInput!): CateringRequest!
    }
`;

export const adminApiExtensions = gql`
    ${common}

    type CateringRequestList implements PaginatedList {
        items: [CateringRequest!]!
        totalItems: Int!
    }

    type ProductionReportItem {
        productVariantId: ID!
        sku: String!
        name: String!
        quantity: Int!
    }

    type RequestProductionReportItem {
        type: String!
        lunchPlan: String!
        deliveryRegion: String
        requestCount: Int!
        portions: Int!
    }

    type OrderAnalyticsSummary {
        orderCount: Int!
        cancelledCount: Int!
        revenueWithTax: Money!
        cancellationReasons: [CancellationReasonMetric!]!
    }

    type CancellationReasonMetric {
        reason: String!
        count: Int!
    }

    input CateringRequestSortParameter {
        id: SortOrder
        createdAt: SortOrder
        updatedAt: SortOrder
        type: SortOrder
        status: SortOrder
        contactName: SortOrder
        company: SortOrder
        lunchPlan: SortOrder
        eventDate: SortOrder
    }

    input CateringRequestListOptions {
        skip: Int
        take: Int
        sort: CateringRequestSortParameter
    }

    extend type Query {
        cateringRequests(options: CateringRequestListOptions): CateringRequestList!
        productionReport(deliveryDate: DateTime!): [ProductionReportItem!]!
        cateringRequestProductionReport(deliveryDate: DateTime!): [RequestProductionReportItem!]!
        orderAnalytics(from: DateTime!, to: DateTime!): OrderAnalyticsSummary!
    }

    extend type Mutation {
        updateCateringRequestStatus(input: UpdateCateringRequestStatusInput!): CateringRequest!
    }
`;
