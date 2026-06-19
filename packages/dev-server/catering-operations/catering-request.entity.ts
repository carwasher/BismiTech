import { DeepPartial, VendureEntity } from '@vendure/core';
import { Column, Entity } from 'typeorm';

@Entity()
export class CateringRequest extends VendureEntity {
    constructor(input?: DeepPartial<CateringRequest>) {
        super(input);
    }

    @Column()
    type: 'tasting' | 'banquet' | 'business-lunch' | 'weekly-menu' | 'catering';

    @Column({ default: 'new' })
    status: 'new' | 'contacted' | 'calculated' | 'confirmed' | 'rejected' | 'completed' | 'cancelled';

    @Column()
    contactName: string;

    @Column({ nullable: true })
    company: string;

    @Column()
    phone: string;

    @Column({ nullable: true })
    email: string;

    @Column({ nullable: true })
    address: string;

    @Column({ nullable: true })
    lunchPlan: string;

    @Column({ nullable: true })
    deliveryRegion: string;

    @Column({ default: 'website' })
    orderSource: string;

    @Column({ type: 'timestamptz', nullable: true })
    eventDate: Date;

    @Column({ nullable: true })
    guestCount: number;

    @Column({ type: 'text', nullable: true })
    comment: string;
}
