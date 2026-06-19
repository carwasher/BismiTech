import { ChangeDetectionStrategy, Component, Input, OnChanges } from '@angular/core';
import { UntypedFormGroup, Validators } from '@angular/forms';

import { CustomFieldConfig, GetAvailableCountriesQuery } from '../../../common/generated-types';

@Component({
    selector: 'vdr-address-form',
    templateUrl: './address-form.component.html',
    styleUrls: ['./address-form.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    standalone: false,
})
export class AddressFormComponent implements OnChanges {
    @Input() customFields: CustomFieldConfig;
    @Input() formGroup: UntypedFormGroup;
    @Input() availableCountries: Array<GetAvailableCountriesQuery['countries']['items']>;

    ngOnChanges() {
        const control = this.formGroup?.get('phoneNumber');
        if (control) {
            control.addValidators(Validators.pattern(/^\+\d{10,15}$/));
            control.updateValueAndValidity({ emitEvent: false });
        }
    }

    normalizePhone(controlName: string) {
        const control = this.formGroup?.get(controlName);
        if (!control) {
            return;
        }
        const normalized = this.getNormalizedPhone(String(control.value ?? ''));
        if (normalized !== control.value) {
            control.setValue(normalized, { emitEvent: false });
        }
    }

    private getNormalizedPhone(value: string) {
        let digits = value.replace(/\D/g, '');
        if (!digits) {
            return value.trim().startsWith('+') ? '+' : '';
        }
        if (digits.startsWith('8')) {
            digits = `7${digits.slice(1)}`;
        }
        return `+${digits.slice(0, 15)}`;
    }
}
