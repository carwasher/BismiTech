export function normalizePhone(value: string) {
    let digits = value.replace(/\D/g, '');
    if (!digits) {
        return value.trim().startsWith('+') ? '+' : '';
    }
    if (digits.startsWith('8')) {
        digits = `7${digits.slice(1)}`;
    }
    return `+${digits.slice(0, 15)}`;
}

export function isValidPhone(value: string | undefined | null) {
    if (!value) {
        return true;
    }
    return /^\+\d{10,15}$/.test(normalizePhone(value));
}
