export const AGE_CONSENT_STORAGE_KEY = 'pleiades_age_16_confirmed_v1';

export function hasAgeConsent(): boolean {
    return localStorage.getItem(AGE_CONSENT_STORAGE_KEY) === 'true';
}

export function setAgeConsent(value: boolean): void {
    if (value) {
        localStorage.setItem(AGE_CONSENT_STORAGE_KEY, 'true');
        return;
    }
    localStorage.removeItem(AGE_CONSENT_STORAGE_KEY);
}
